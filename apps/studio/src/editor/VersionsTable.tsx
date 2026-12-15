import { when, type ScreenVersion } from '../admin';

interface Props {
  versions: ScreenVersion[];
  liveVersion: number;
  busy: boolean;
  onOpen(version: ScreenVersion): void;
  onCompare(version: ScreenVersion): void;
  onPublish(version: number): void;
  onRetire(version: number): void;
}

const BADGE: Record<ScreenVersion['status'], string> = { draft: 'Draft', published: 'Published', retired: 'Retired' };

/**
 * Every saved version, newest first: its status, the oldest renderer that can draw it, and
 * Open, Compare, Publish (Roll back for older ones) and Retire.
 */
export function VersionsTable({ versions, liveVersion, busy, onOpen, onCompare, onPublish, onRetire }: Props) {
  return (
    <section aria-labelledby="versions-heading" className="studio-section">
      <h2 id="versions-heading">Versions</h2>
      <table className="studio-table">
        <thead>
          <tr>
            <th scope="col">Version</th>
            <th scope="col">Needs renderer</th>
            <th scope="col">Saved</th>
            <th scope="col">Note</th>
            <th scope="col">
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {versions.map((version) => (
            <tr key={version.version} aria-current={version.live ? 'true' : undefined} className={version.status === 'retired' ? 'row-retired' : undefined}>
              <td>
                v{version.version}
                {version.live ? <span className="badge badge-live">Live</span> : <span className={`badge badge-${version.status}`}>{BADGE[version.status]}</span>}
                <span className="hash" title={`Content hash ${version.hash}`}>
                  {version.hash.slice(7, 15)}
                </span>
              </td>
              <td>{version.minRenderer}</td>
              <td>
                {when(version.createdAt)} by {version.createdBy}
              </td>
              <td>{version.note || <span className="studio-muted">—</span>}</td>
              <td className="row-actions">
                <button type="button" className="link-button" onClick={() => onOpen(version)}>
                  Open<span className="visually-hidden"> version {version.version}</span>
                </button>
                {!version.live && (
                  <button type="button" className="link-button" onClick={() => onCompare(version)}>
                    Compare<span className="visually-hidden"> version {version.version}</span>
                  </button>
                )}
                {!version.live && version.status !== 'retired' && (
                  <>
                    <button type="button" className="button button-small" disabled={busy} onClick={() => onPublish(version.version)}>
                      {/* Back to a version that was live before is a rollback; a draft never published is published, however old. */}
                      {version.status === 'published' && version.version < liveVersion ? `Roll back to v${version.version}` : `Publish v${version.version}`}
                    </button>
                    <button type="button" className="link-button" disabled={busy} onClick={() => onRetire(version.version)}>
                      Retire<span className="visually-hidden"> version {version.version}</span>
                    </button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
