import { when, type AuditEntry } from '../admin';

const VERB: Record<string, string> = { save: 'saved', publish: 'published', seed: 'loaded', retire: 'retired' };

/** Who did what, newest first. */
export function ChangeLog({ entries }: { entries: AuditEntry[] }) {
  return (
    <section aria-labelledby="log-heading" className="studio-section">
      <h2 id="log-heading">Change log</h2>
      <ol className="change-log">
        {entries.map((entry) => (
          <li key={`${entry.at}-${entry.action}-${entry.version}`}>
            <time dateTime={entry.at}>{when(entry.at)}</time> {entry.by} {VERB[entry.action] ?? entry.action} version {entry.version}
            {entry.note && <span className="studio-muted"> · {entry.note}</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}
