import { when, type AuditEntry } from '../admin';

const VERB: Record<string, string> = { save: 'saved', publish: 'published', seed: 'loaded', retire: 'retired' };

/** Who did what, newest first. Closed until asked for: the versions table above says what is live. */
export function ChangeLog({ entries }: { entries: AuditEntry[] }) {
  return (
    <details className="studio-section change-log-box">
      <summary className="button button-small">
        <span className="when-closed">Show</span>
        <span className="when-open">Hide</span>&nbsp;change log ({entries.length})
      </summary>
      <h2 className="visually-hidden">Change log</h2>
      <ol className="change-log">
        {entries.map((entry) => (
          <li key={`${entry.at}-${entry.action}-${entry.version}`}>
            <time dateTime={entry.at}>{when(entry.at)}</time> {entry.by} {VERB[entry.action] ?? entry.action} version {entry.version}
            {entry.note && <span className="studio-muted"> · {entry.note}</span>}
          </li>
        ))}
      </ol>
    </details>
  );
}
