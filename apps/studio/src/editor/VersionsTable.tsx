import { when, type ScreenVersion } from '../admin';

interface Props {
  versions: ScreenVersion[];
  liveVersion: number;
  busy: boolean;
  onOpen(version: ScreenVersion): void;
  onCompare(version: ScreenVersion): void;
  onPublish(version: number): void;
}

/** Every saved version, newest first, with Open, Compare and Publish (Roll back for older ones). */
export function VersionsTable({ versions, liveVersion, busy, onOpen, onCompare, onPublish }: Props) {
  return (
    <section aria-labelledby="versions-heading" className="studio-section">
      <h2 id="versions-heading">Versions</h2>
      <table className="studio-table">
        <thead>
          <tr>
            <th scope="col">Version</th>
            <th scope="col">Saved</th>
            <th scope="col">Note</th>
            <th scope="col">
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {versions.map((version) => (
            <tr key={version.version} aria-current={version.live ? 'true' : undefined}>
              <td>
                v{version.version}
                {version.live ? <span className="badge badge-live">Live</span> : version.version > liveVersion && <span className="badge badge-draft">Draft</span>}
              </td>
              <td>
                {when(version.createdAt)} by {version.createdBy}
              </td>
              <td>{version.note || <span className="studio-muted">—</span>}</td>
              <td className="row-actions">
                <button type="button" className="link-button" onClick={() => onOpen(version)}>
                  Open<span className="visually-hidden"> version {version.version}</span>
                </button>
                {!version.live && (
                  <>
                    <button type="button" className="link-button" onClick={() => onCompare(version)}>
                      Compare<span className="visually-hidden"> version {version.version}</span>
                    </button>
                    <button type="button" className="button button-small" disabled={busy} onClick={() => onPublish(version.version)}>
                      {version.version < liveVersion ? `Roll back to v${version.version}` : `Publish v${version.version}`}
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
