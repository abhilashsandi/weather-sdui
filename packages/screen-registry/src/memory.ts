import { checkTemplate, cleanName, cleanNote } from './check.js';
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

/**
 * The registry in memory, for tests, and the base of the file registry. Behaves exactly like
 * the DynamoDB one; all of them pass the same tests.
 */
export function createMemoryRegistry({ now = () => new Date(), initial, persist }: MemoryRegistryOptions = {}): ScreenRegistry {
  const screens = new Map<string, ScreenSummary>((initial?.screens ?? []).map((s) => [s.screenId, s]));
  const versions = new Map<string, ScreenVersion[]>();
  for (const version of initial?.versions ?? []) versions.set(version.screenId, [...(versions.get(version.screenId) ?? []), version]);
  for (const list of versions.values()) list.sort((a, b) => a.version - b.version);
  const audit: AuditEntry[] = [...(initial?.audit ?? [])];
  const copy = <T>(value: T): T => structuredClone(value);
  const log = (entry: AuditEntry) => audit.push(entry);
  const persisted = () =>
    persist?.({ screens: [...screens.values()], versions: [...versions.values()].flat(), audit }) ?? Promise.resolve();

  const registry: ScreenRegistry = {
    async live(screenId) {
      const summary = screens.get(screenId);
      return summary && copy(versions.get(screenId)!.find((v) => v.version === summary.liveVersion));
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
      return copy(versions.get(screenId)?.find((v) => v.version === version));
    },
    async save({ screenId, template, baseVersion, by, note }) {
      const summary = screens.get(screenId);
      if (!summary) throw new RegistryError('NOT_FOUND', `There is no screen "${screenId}".`);
      if (summary.latestVersion !== baseVersion) {
        throw new RegistryError('CONFLICT', `Version ${summary.latestVersion} was saved after version ${baseVersion}.`);
      }
      const version = baseVersion + 1;
      const at = now().toISOString();
      const saved: ScreenVersion = {
        screenId,
        version,
        template: checkTemplate(screenId, template, version),
        createdAt: at,
        createdBy: cleanName(by),
        note: cleanNote(note),
        source: 'studio',
      };
      versions.get(screenId)!.push(saved);
      screens.set(screenId, { ...summary, latestVersion: version, updatedAt: at, updatedBy: saved.createdBy });
      log({ screenId, at, by: saved.createdBy, action: 'save', version, note: saved.note });
      await persisted();
      return copy(saved);
    },
    async publish({ screenId, version, by, note }) {
      const summary = screens.get(screenId);
      if (!summary) throw new RegistryError('NOT_FOUND', `There is no screen "${screenId}".`);
      if (!versions.get(screenId)!.some((v) => v.version === version)) {
        throw new RegistryError('NOT_FOUND', `Screen "${screenId}" has no version ${version}.`);
      }
      const at = now().toISOString();
      const next = { ...summary, liveVersion: version, updatedAt: at, updatedBy: cleanName(by) };
      screens.set(screenId, next);
      log({ screenId, at, by: next.updatedBy, action: 'publish', version, note: cleanNote(note) });
      await persisted();
      return copy(next);
    },
    async audit(screenId, limit = 50) {
      return copy(audit.filter((entry) => entry.screenId === screenId).reverse().slice(0, limit));
    },
    async seed(value, by) {
      const screenId = (value as { screenId?: unknown })?.screenId;
      if (typeof screenId !== 'string') throw new RegistryError('INVALID', 'The layout has no screenId.');
      if (screens.has(screenId)) return false;
      const at = now().toISOString();
      const first: ScreenVersion = {
        screenId,
        version: 1,
        template: checkTemplate(screenId, value, 1),
        createdAt: at,
        createdBy: cleanName(by),
        note: 'Loaded from the module',
        source: 'seed',
      };
      versions.set(screenId, [first]);
      screens.set(screenId, { screenId, liveVersion: 1, latestVersion: 1, updatedAt: at, updatedBy: first.createdBy });
      log({ screenId, at, by: first.createdBy, action: 'seed', version: 1, note: first.note });
      await persisted();
      return true;
    },
  };
  return registry;
}
