import { checkTemplate, cleanCorrelation, cleanName, cleanNote, describeTemplate, keyOf } from './check.js';
import { RegistryError, type AuditEntry, type ScreenRegistry, type ScreenSummary, type ScreenVersion } from './types.js';

/** Everything the in-memory registry holds, as plain data that can be written to a file. */
export interface RegistrySnapshot {
  screens: ScreenSummary[];
  versions: ScreenVersion[];
  audit: AuditEntry[];
}

export interface MemoryRegistryOptions {
  now?: () => Date;
  /** Starting contents, such as a file read back. */
  initial?: RegistrySnapshot;
  /** Called after every change, and awaited, so a file stays in step. */
  persist?: (snapshot: RegistrySnapshot) => Promise<void>;
}

/** Versions saved before hashes and statuses existed get them on read. */
export function upgradeVersion(version: Omit<ScreenVersion, 'hash' | 'minRenderer' | 'status'> & Partial<ScreenVersion>): ScreenVersion {
  const described = describeTemplate(version.template);
  return {
    ...version,
    hash: version.hash ?? described.hash,
    minRenderer: version.minRenderer ?? described.minRenderer,
    status: version.status ?? 'published',
  };
}

/**
 * The registry in memory, for tests, and the base of the file registry. Behaves exactly like
 * the DynamoDB one; all of them pass the same tests.
 */
export function createMemoryRegistry({ now = () => new Date(), initial, persist }: MemoryRegistryOptions = {}): ScreenRegistry {
  const screens = new Map<string, ScreenSummary>((initial?.screens ?? []).map((s) => [s.screenId, s]));
  const versions = new Map<string, ScreenVersion[]>();
  for (const version of (initial?.versions ?? []).map(upgradeVersion)) {
    versions.set(version.screenId, [...(versions.get(version.screenId) ?? []), version]);
  }
  for (const list of versions.values()) list.sort((a, b) => a.version - b.version);
  const audit: AuditEntry[] = [...(initial?.audit ?? [])];
  const copy = <T>(value: T): T => structuredClone(value);
  const log = (entry: AuditEntry) => {
    if (!entry.correlationId) delete entry.correlationId;
    audit.push(entry);
  };
  /** The whole state, to put back if writing a change fails. */
  const remember = () => structuredClone({ screens: [...screens], versions: [...versions], audit: [...audit] });
  /**
   * Writes the state after a change. If the write fails, the change is undone in memory too, so
   * memory never serves what the file does not hold, and the error goes to the caller.
   */
  const persisted = async (before: ReturnType<typeof remember>) => {
    if (!persist) return;
    try {
      await persist({ screens: [...screens.values()], versions: [...versions.values()].flat(), audit });
    } catch (error) {
      screens.clear();
      for (const [id, summary] of before.screens) screens.set(id, summary);
      versions.clear();
      for (const [id, list] of before.versions) versions.set(id, list);
      audit.splice(0, audit.length, ...before.audit);
      throw error;
    }
  };
  const find = (screenId: string, version: number) => versions.get(screenId)?.find((v) => v.version === version);

  const registry: ScreenRegistry = {
    async live(screenId) {
      const summary = screens.get(screenId);
      return summary && copy(find(screenId, summary.liveVersion));
    },
    async list() {
      return copy([...screens.values()].sort((a, b) => a.screenId.localeCompare(b.screenId)));
    },
    async summary(screenId) {
      return copy(screens.get(screenId));
    },
    async versions(screenId) {
      return copy([...(versions.get(screenId) ?? [])].reverse());
    },
    async version(screenId, version) {
      return copy(find(screenId, version));
    },
    async create({ screenId, template, by, note, correlationId }) {
      if (screens.has(screenId)) throw new RegistryError('CONFLICT', `There is already a screen "${screenId}".`);
      const at = now().toISOString();
      const checked = checkTemplate(screenId, template, 1);
      const before = remember();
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
      versions.set(screenId, [first]);
      screens.set(screenId, { screenId, liveVersion: 0, latestVersion: 1, updatedAt: at, updatedBy: first.createdBy });
      log({ screenId, at, by: first.createdBy, action: 'create', version: 1, note: first.note, correlationId: cleanCorrelation(correlationId) });
      await persisted(before);
      return copy(first);
    },
    async save({ screenId, template, baseVersion, by, note, correlationId, source = 'studio' }) {
      const summary = screens.get(screenId);
      if (!summary) throw new RegistryError('NOT_FOUND', `There is no screen "${screenId}".`);
      if (summary.latestVersion !== baseVersion) {
        throw new RegistryError('CONFLICT', `Version ${summary.latestVersion} was saved after version ${baseVersion}.`);
      }
      const version = baseVersion + 1;
      const at = now().toISOString();
      const checked = checkTemplate(screenId, template, version);
      const before = remember();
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
      versions.get(screenId)!.push(saved);
      screens.set(screenId, { ...summary, latestVersion: version, updatedAt: at, updatedBy: saved.createdBy });
      log({ screenId, at, by: saved.createdBy, action: 'save', version, note: saved.note, correlationId: cleanCorrelation(correlationId) });
      await persisted(before);
      return copy(saved);
    },
    async publish({ screenId, version, by, note, correlationId }) {
      const summary = screens.get(screenId);
      if (!summary) throw new RegistryError('NOT_FOUND', `There is no screen "${screenId}".`);
      const target = find(screenId, version);
      if (!target) throw new RegistryError('NOT_FOUND', `Screen "${screenId}" has no version ${version}.`);
      if (target.status === 'retired') throw new RegistryError('INVALID', `Version ${version} is retired and cannot be published.`);
      const before = remember();
      const at = now().toISOString();
      if (target.status === 'draft' && summary.liveVersion > 0 && summary.liveVersion !== version) target.previous = summary.liveVersion;
      target.status = 'published';
      const next = { ...summary, liveVersion: version, updatedAt: at, updatedBy: cleanName(by) };
      screens.set(screenId, next);
      log({ screenId, at, by: next.updatedBy, action: 'publish', version, note: cleanNote(note), correlationId: cleanCorrelation(correlationId) });
      await persisted(before);
      return copy(next);
    },
    async retire({ screenId, version, by, note, correlationId }) {
      const summary = screens.get(screenId);
      const target = find(screenId, version);
      if (!summary || !target) throw new RegistryError('NOT_FOUND', `Screen "${screenId}" has no version ${version}.`);
      if (summary.liveVersion === version) throw new RegistryError('INVALID', `Version ${version} is live; publish another version first.`);
      const before = remember();
      const at = now().toISOString();
      target.status = 'retired';
      screens.set(screenId, { ...summary, updatedAt: at, updatedBy: cleanName(by) });
      log({ screenId, at, by: cleanName(by), action: 'retire', version, note: cleanNote(note), correlationId: cleanCorrelation(correlationId) });
      await persisted(before);
      return copy(target);
    },
    async unpublish({ screenId, by, note, correlationId }) {
      const summary = screens.get(screenId);
      if (!summary) throw new RegistryError('NOT_FOUND', `There is no screen "${screenId}".`);
      if (summary.liveVersion === 0) throw new RegistryError('INVALID', `"${screenId}" is not live.`);
      const before = remember();
      const at = now().toISOString();
      const next = { ...summary, liveVersion: 0, updatedAt: at, updatedBy: cleanName(by) };
      screens.set(screenId, next);
      log({ screenId, at, by: next.updatedBy, action: 'unpublish', version: summary.liveVersion, note: cleanNote(note), correlationId: cleanCorrelation(correlationId) });
      await persisted(before);
      return copy(next);
    },
    async remove({ screenId, by, note, correlationId }) {
      const summary = screens.get(screenId);
      if (!summary) throw new RegistryError('NOT_FOUND', `There is no screen "${screenId}".`);
      if (summary.liveVersion !== 0) throw new RegistryError('INVALID', `"${screenId}" is live; take it down first.`);
      const before = remember();
      screens.delete(screenId);
      versions.delete(screenId);
      log({ screenId, at: now().toISOString(), by: cleanName(by), action: 'delete', version: summary.latestVersion, note: cleanNote(note), correlationId: cleanCorrelation(correlationId) });
      await persisted(before);
    },
    async audit(screenId, limit = 50) {
      return copy(audit.filter((entry) => entry.screenId === screenId).reverse().slice(0, limit));
    },
    async seed(value, by) {
      const screenId = keyOf(value);
      if (screenId === undefined) throw new RegistryError('INVALID', 'The layout has no screenId.');
      if (screens.has(screenId)) return false;
      const at = now().toISOString();
      const checked = checkTemplate(screenId, value, 1);
      const before = remember();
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
      versions.set(screenId, [first]);
      screens.set(screenId, { screenId, liveVersion: 1, latestVersion: 1, updatedAt: at, updatedBy: first.createdBy });
      log({ screenId, at, by: first.createdBy, action: 'seed', version: 1, note: first.note });
      await persisted(before);
      return true;
    },
  };
  return registry;
}
