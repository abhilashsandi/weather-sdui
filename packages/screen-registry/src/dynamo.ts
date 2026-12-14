import {
  CreateTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
  ResourceNotFoundException,
  TransactionCanceledException,
  waitUntilTableExists,
  type DynamoDBClientConfig,
} from '@aws-sdk/client-dynamodb';
import { BatchWriteCommand, DynamoDBDocumentClient, GetCommand, QueryCommand, ScanCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { ScreenTemplate } from '@weather-sdui/sdui-contract';
import { checkTemplate, cleanCorrelation, cleanName, cleanNote, describeTemplate, keyOf } from './check.js';
import { upgradeVersion } from './memory.js';
import { RegistryError, type AuditEntry, type ScreenRegistry, type ScreenSummary, type ScreenVersion } from './types.js';

export interface DynamoRegistryOptions {
  table: string;
  /** For DynamoDB Local, such as http://localhost:8000. Leave out for AWS. */
  endpoint?: string;
  region?: string;
  client?: DynamoDBClient;
  now?: () => Date;
}

/*
 * One table, one partition per screen:
 *
 *   pk               sk                          what
 *   SCREEN#<id>      META                        live and latest version numbers
 *   SCREEN#<id>      V#0000000003                a saved version: the layout as a document
 *   SCREEN#<id>      AUDIT#<time>#<random>       who did what
 *
 * Versions are never changed after they are written. Publishing moves the live number.
 */
const pk = (screenId: string) => `SCREEN#${screenId}`;
const META = 'META';
const versionKey = (version: number) => `V#${String(version).padStart(10, '0')}`;
const auditKey = (at: string) => `AUDIT#${at}#${Math.random().toString(36).slice(2, 8)}`;

export function createDynamoRegistry(options: DynamoRegistryOptions): ScreenRegistry & { ensureTable(attempts?: number): Promise<void> } {
  const { table, now = () => new Date() } = options;
  const client =
    options.client ??
    new DynamoDBClient({
      region: options.region ?? 'us-east-1',
      ...(options.endpoint ? { endpoint: options.endpoint } : {}),
    } satisfies DynamoDBClientConfig);
  const db = DynamoDBDocumentClient.from(client, { marshallOptions: { removeUndefinedValues: true } });

  const toSummary = (item: Record<string, any>): ScreenSummary => ({
    screenId: item.screenId,
    liveVersion: item.liveVersion,
    latestVersion: item.latestVersion,
    updatedAt: item.updatedAt,
    updatedBy: item.updatedBy,
  });
  // What comes back from the database is checked again, like any other input.
  const toVersion = (item: Record<string, any>): ScreenVersion =>
    upgradeVersion({
      screenId: item.screenId,
      version: item.version,
      template: ScreenTemplate.parse(item.template),
      ...(item.hash && { hash: item.hash }),
      ...(item.minRenderer && { minRenderer: item.minRenderer }),
      ...(item.status && { status: item.status }),
      ...(item.previous && { previous: item.previous }),
      createdAt: item.createdAt,
      createdBy: item.createdBy,
      note: item.note ?? '',
      source: item.source,
    });
  const toAudit = (item: Record<string, any>): AuditEntry => ({
    screenId: item.screenId,
    at: item.at,
    by: item.by,
    action: item.action,
    version: item.version,
    note: item.note ?? '',
    ...(item.correlationId && { correlationId: item.correlationId }),
  });
  const auditItem = (entry: AuditEntry) => ({ Put: { TableName: table, Item: { pk: pk(entry.screenId), sk: auditKey(entry.at), ...entry } } });

  async function meta(screenId: string) {
    const { Item } = await db.send(new GetCommand({ TableName: table, Key: { pk: pk(screenId), sk: META }, ConsistentRead: true }));
    return Item && toSummary(Item);
  }

  async function getVersion(screenId: string, version: number) {
    const { Item } = await db.send(new GetCommand({ TableName: table, Key: { pk: pk(screenId), sk: versionKey(version) } }));
    return Item && toVersion(Item);
  }

  /** Runs a transaction; a failed condition becomes `onConflict()` instead of a database error. */
  async function transact(items: NonNullable<ConstructorParameters<typeof TransactWriteCommand>[0]['TransactItems']>, onConflict: () => never) {
    try {
      await db.send(new TransactWriteCommand({ TransactItems: items }));
    } catch (error) {
      if (error instanceof TransactionCanceledException && error.CancellationReasons?.some((r) => r.Code === 'ConditionalCheckFailed')) onConflict();
      throw error;
    }
  }

  return {
    async ensureTable(attempts = 30) {
      // DynamoDB Local may still be starting, so keep trying for a while (one try a second).
      for (let attempt = 1; ; attempt += 1) {
        try {
          await client.send(new DescribeTableCommand({ TableName: table }));
          return;
        } catch (error) {
          if (error instanceof ResourceNotFoundException) break;
          if (attempt >= attempts) throw error;
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      }
      await client.send(
        new CreateTableCommand({
          TableName: table,
          BillingMode: 'PAY_PER_REQUEST',
          AttributeDefinitions: [
            { AttributeName: 'pk', AttributeType: 'S' },
            { AttributeName: 'sk', AttributeType: 'S' },
          ],
          KeySchema: [
            { AttributeName: 'pk', KeyType: 'HASH' },
            { AttributeName: 'sk', KeyType: 'RANGE' },
          ],
        }),
      );
      await waitUntilTableExists({ client, maxWaitTime: 30 }, { TableName: table });
    },

    async live(screenId) {
      const summary = await meta(screenId);
      return summary && getVersion(screenId, summary.liveVersion);
    },

    async list() {
      const found: ScreenSummary[] = [];
      let start: Record<string, any> | undefined;
      // A scan is fine for a few screens; a real registry would add an index for listing.
      do {
        const page = await db.send(
          new ScanCommand({ TableName: table, FilterExpression: 'sk = :meta', ExpressionAttributeValues: { ':meta': META }, ExclusiveStartKey: start }),
        );
        found.push(...(page.Items ?? []).map(toSummary));
        start = page.LastEvaluatedKey;
      } while (start);
      return found.sort((a, b) => a.screenId.localeCompare(b.screenId));
    },

    summary: meta,

    async versions(screenId) {
      const found: ScreenVersion[] = [];
      let start: Record<string, any> | undefined;
      do {
        const page = await db.send(
          new QueryCommand({
            TableName: table,
            KeyConditionExpression: 'pk = :pk AND begins_with(sk, :v)',
            ExpressionAttributeValues: { ':pk': pk(screenId), ':v': 'V#' },
            ScanIndexForward: false,
            ExclusiveStartKey: start,
          }),
        );
        found.push(...(page.Items ?? []).map(toVersion));
        start = page.LastEvaluatedKey;
      } while (start);
      return found;
    },

    version: getVersion,

    async create({ screenId, template, by, note, correlationId }) {
      if (await meta(screenId)) throw new RegistryError('CONFLICT', `There is already a screen "${screenId}".`);
      const at = now().toISOString();
      const checked = checkTemplate(screenId, template, 1);
      const first: ScreenVersion = {
        screenId,
        version: 1,
        template: checked,
        ...describeTemplate(checked),
        status: 'draft',
        createdAt: at,
        createdBy: cleanName(by),
        note: cleanNote(note),
        source: 'studio',
      };
      await transact(
        [
          {
            // Only if nobody made the same screen a moment ago.
            Put: {
              TableName: table,
              Item: { pk: pk(screenId), sk: META, screenId, liveVersion: 0, latestVersion: 1, updatedAt: at, updatedBy: first.createdBy },
              ConditionExpression: 'attribute_not_exists(pk)',
            },
          },
          // Not over a version a delete of the same id has not cleared yet.
          { Put: { TableName: table, Item: { pk: pk(screenId), sk: versionKey(1), ...first }, ConditionExpression: 'attribute_not_exists(pk)' } },
          auditItem({ screenId, at, by: first.createdBy, action: 'create', version: 1, note: first.note, correlationId: cleanCorrelation(correlationId) }),
        ],
        () => {
          throw new RegistryError('CONFLICT', `There is already a screen "${screenId}".`);
        },
      );
      return first;
    },

    async save({ screenId, template, baseVersion, by, note, correlationId, source = 'studio' }) {
      if (!(await meta(screenId))) throw new RegistryError('NOT_FOUND', `There is no screen "${screenId}".`);
      const version = baseVersion + 1;
      const at = now().toISOString();
      const checked = checkTemplate(screenId, template, version);
      const saved: ScreenVersion = {
        screenId,
        version,
        template: checked,
        ...describeTemplate(checked),
        status: 'draft',
        createdAt: at,
        createdBy: cleanName(by),
        note: cleanNote(note),
        source,
      };
      await transact(
        [
          {
            // Only if nobody saved since the editor loaded `baseVersion`.
            Update: {
              TableName: table,
              Key: { pk: pk(screenId), sk: META },
              UpdateExpression: 'SET latestVersion = :next, updatedAt = :at, updatedBy = :by',
              ConditionExpression: 'latestVersion = :base',
              ExpressionAttributeValues: { ':next': version, ':base': baseVersion, ':at': at, ':by': saved.createdBy },
            },
          },
          { Put: { TableName: table, Item: { pk: pk(screenId), sk: versionKey(version), ...saved }, ConditionExpression: 'attribute_not_exists(pk)' } },
          auditItem({ screenId, at, by: saved.createdBy, action: 'save', version, note: saved.note, correlationId: cleanCorrelation(correlationId) }),
        ],
        () => {
          throw new RegistryError('CONFLICT', `Another version was saved after version ${baseVersion}.`);
        },
      );
      return saved;
    },

    async publish({ screenId, version, by, note, correlationId }) {
      const target = await getVersion(screenId, version);
      if (!target) throw new RegistryError('NOT_FOUND', `Screen "${screenId}" has no version ${version}.`);
      if (target.status === 'retired') throw new RegistryError('INVALID', `Version ${version} is retired and cannot be published.`);
      const current = (await meta(screenId))?.liveVersion;
      const at = now().toISOString();
      const name = cleanName(by);
      await transact(
        [
          {
            // Published from now on, unless someone retired it a moment ago.
            Update: {
              TableName: table,
              Key: { pk: pk(screenId), sk: versionKey(version) },
              // A first publish records the version it replaced, for rollback.
              UpdateExpression: target.status === 'draft' && current && current !== version ? 'SET #status = :published, previous = :previous' : 'SET #status = :published',
              ConditionExpression: 'attribute_exists(pk) AND (attribute_not_exists(#status) OR #status <> :retired)',
              ExpressionAttributeNames: { '#status': 'status' },
              ExpressionAttributeValues: {
                ':published': 'published',
                ':retired': 'retired',
                ...(target.status === 'draft' && current && current !== version && { ':previous': current }),
              },
            },
          },
          {
            Update: {
              TableName: table,
              Key: { pk: pk(screenId), sk: META },
              UpdateExpression: 'SET liveVersion = :v, updatedAt = :at, updatedBy = :by',
              ConditionExpression: 'attribute_exists(pk)',
              ExpressionAttributeValues: { ':v': version, ':at': at, ':by': name },
            },
          },
          auditItem({ screenId, at, by: name, action: 'publish', version, note: cleanNote(note), correlationId: cleanCorrelation(correlationId) }),
        ],
        () => {
          throw new RegistryError('NOT_FOUND', `Screen "${screenId}" has no version ${version}.`);
        },
      );
      return (await meta(screenId))!;
    },

    async retire({ screenId, version, by, note, correlationId }) {
      const [summary, target] = await Promise.all([meta(screenId), getVersion(screenId, version)]);
      if (!summary || !target) throw new RegistryError('NOT_FOUND', `Screen "${screenId}" has no version ${version}.`);
      if (summary.liveVersion === version) throw new RegistryError('INVALID', `Version ${version} is live; publish another version first.`);
      const at = now().toISOString();
      const name = cleanName(by);
      await transact(
        [
          {
            // Only while it is not the live version.
            Update: {
              TableName: table,
              Key: { pk: pk(screenId), sk: META },
              UpdateExpression: 'SET updatedAt = :at, updatedBy = :by',
              ConditionExpression: 'liveVersion <> :v',
              ExpressionAttributeValues: { ':v': version, ':at': at, ':by': name },
            },
          },
          {
            Update: {
              TableName: table,
              Key: { pk: pk(screenId), sk: versionKey(version) },
              UpdateExpression: 'SET #status = :retired',
              ConditionExpression: 'attribute_exists(pk)',
              ExpressionAttributeNames: { '#status': 'status' },
              ExpressionAttributeValues: { ':retired': 'retired' },
            },
          },
          auditItem({ screenId, at, by: name, action: 'retire', version, note: cleanNote(note), correlationId: cleanCorrelation(correlationId) }),
        ],
        () => {
          throw new RegistryError('CONFLICT', `Version ${version} became live or changed; reload and try again.`);
        },
      );
      return { ...target, status: 'retired' };
    },

    async unpublish({ screenId, by, note, correlationId }) {
      const summary = await meta(screenId);
      if (!summary) throw new RegistryError('NOT_FOUND', `There is no screen "${screenId}".`);
      if (summary.liveVersion === 0) throw new RegistryError('INVALID', `"${screenId}" is not live.`);
      const at = now().toISOString();
      const name = cleanName(by);
      await transact(
        [
          {
            // Only if the live version is still the one read above.
            Update: {
              TableName: table,
              Key: { pk: pk(screenId), sk: META },
              UpdateExpression: 'SET liveVersion = :none, updatedAt = :at, updatedBy = :by',
              ConditionExpression: 'liveVersion = :live',
              ExpressionAttributeValues: { ':none': 0, ':live': summary.liveVersion, ':at': at, ':by': name },
            },
          },
          auditItem({ screenId, at, by: name, action: 'unpublish', version: summary.liveVersion, note: cleanNote(note), correlationId: cleanCorrelation(correlationId) }),
        ],
        () => {
          throw new RegistryError('CONFLICT', `"${screenId}" changed; reload and try again.`);
        },
      );
      return (await meta(screenId))!;
    },

    async remove({ screenId, by, note, correlationId }) {
      const summary = await meta(screenId);
      if (!summary) throw new RegistryError('NOT_FOUND', `There is no screen "${screenId}".`);
      if (summary.liveVersion !== 0) throw new RegistryError('INVALID', `"${screenId}" is live; take it down first.`);
      const at = now().toISOString();
      // The summary goes first, only while nothing is live: from then on the screen is not listed or served.
      await transact(
        [
          { Delete: { TableName: table, Key: { pk: pk(screenId), sk: META }, ConditionExpression: 'liveVersion = :none', ExpressionAttributeValues: { ':none': 0 } } },
          auditItem({ screenId, at, by: cleanName(by), action: 'delete', version: summary.latestVersion, note: cleanNote(note), correlationId: cleanCorrelation(correlationId) }),
        ],
        () => {
          throw new RegistryError('CONFLICT', `"${screenId}" was published a moment ago; reload and try again.`);
        },
      );
      // Then the versions, 25 at a time. The change log stays.
      const keys: { pk: string; sk: string }[] = [];
      let start: Record<string, any> | undefined;
      do {
        const page = await db.send(
          new QueryCommand({
            TableName: table,
            KeyConditionExpression: 'pk = :pk AND begins_with(sk, :v)',
            ExpressionAttributeValues: { ':pk': pk(screenId), ':v': 'V#' },
            ProjectionExpression: 'pk, sk',
            ExclusiveStartKey: start,
          }),
        );
        keys.push(...((page.Items ?? []) as { pk: string; sk: string }[]));
        start = page.LastEvaluatedKey;
      } while (start);
      for (let i = 0; i < keys.length; i += 25) {
        let requests: Record<string, any> | undefined = { [table]: keys.slice(i, i + 25).map((Key) => ({ DeleteRequest: { Key } })) };
        // DynamoDB may hand some back unprocessed under load: send those again.
        while (requests && Object.keys(requests).length > 0) {
          const result: { UnprocessedItems?: Record<string, any> } = await db.send(new BatchWriteCommand({ RequestItems: requests }));
          requests = result.UnprocessedItems;
        }
      }
    },

    async audit(screenId, limit = 50) {
      const page = await db.send(
        new QueryCommand({
          TableName: table,
          KeyConditionExpression: 'pk = :pk AND begins_with(sk, :a)',
          ExpressionAttributeValues: { ':pk': pk(screenId), ':a': 'AUDIT#' },
          ScanIndexForward: false,
          Limit: limit,
        }),
      );
      return (page.Items ?? []).map(toAudit);
    },

    async seed(value, by) {
      const screenId = keyOf(value);
      if (screenId === undefined) throw new RegistryError('INVALID', 'The layout has no screenId.');
      // A screen it already has is left alone before any check, as in the memory registry: a
      // changed file is handled by seedFromFiles as a draft, and must not stop the BFF starting.
      if (await meta(screenId)) return false;
      const at = now().toISOString();
      const checked = checkTemplate(screenId, value, 1);
      const first: ScreenVersion = {
        screenId,
        version: 1,
        template: checked,
        ...describeTemplate(checked),
        status: 'published',
        createdAt: at,
        createdBy: cleanName(by),
        note: 'Loaded from the module',
        source: 'seed',
      };
      try {
        await transact(
          [
            {
              Put: {
                TableName: table,
                Item: { pk: pk(screenId), sk: META, screenId, liveVersion: 1, latestVersion: 1, updatedAt: at, updatedBy: first.createdBy },
                ConditionExpression: 'attribute_not_exists(pk)',
              },
            },
            { Put: { TableName: table, Item: { pk: pk(screenId), sk: versionKey(1), ...first } } },
            auditItem({ screenId, at, by: first.createdBy, action: 'seed', version: 1, note: first.note }),
          ],
          () => {
            throw new RegistryError('CONFLICT', 'already seeded');
          },
        );
        return true;
      } catch (error) {
        if (error instanceof RegistryError && error.code === 'CONFLICT') return false;
        throw error;
      }
    },
  };
}
