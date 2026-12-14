import Link from 'next/link';
import { adminOnServer, SUMMARY, when, type ScreenSummary } from '../src/admin';

export const dynamic = 'force-dynamic';

export default async function Home() {
  let screens: ScreenSummary[] = [];
  let problem = '';
  try {
    screens = (await adminOnServer<{ screens: ScreenSummary[] }>(`{ screens { ${SUMMARY} } }`)).screens;
  } catch (error) {
    problem = error instanceof Error ? error.message : String(error);
  }

  return (
    <>
      <div className="list-head">
        <h1 className="studio-title">Screens</h1>
        <Link href="/pages/new" className="button button-primary">
          New page
        </Link>
      </div>
      <p className="studio-lead">
        Each screen&apos;s layout is stored in the screen registry. Edit it as JSON, check it against live data, save a version,
        then publish it. The app shows the published version without a deploy. A variant, such as the expert one, is the layout
        for one persona: it has its own versions and rollback, and people without a variant of their own get the default layout.
        A page made here shows data a module already loads: it reaches the apps&apos; menus when it is published.
      </p>
      {problem ? (
        <p className="studio-alert" role="alert">
          The screen list could not be loaded: {problem}
        </p>
      ) : screens.length === 0 ? (
        <p className="studio-lead">The registry has no screens yet. The BFF adds the modules&apos; layouts when it starts.</p>
      ) : (
        <table className="studio-table">
          <thead>
            <tr>
              <th scope="col">Screen</th>
              <th scope="col">Live</th>
              <th scope="col">Newest</th>
              <th scope="col">Last change</th>
            </tr>
          </thead>
          <tbody>
            {screens.map((screen) => (
              <tr key={screen.screenId}>
                <td>
                  <Link href={`/screens/${encodeURIComponent(screen.screenId)}`}>{screen.screenId}</Link>
                  {screen.screenId.includes('~') ? <span className="badge badge-variant">{screen.screenId.split('~')[1]} variant</span> : null}
                  {screen.page ? (
                    <span className="badge badge-page">
                      Studio page {screen.page.path}, data from {screen.page.dataFrom}
                    </span>
                  ) : null}
                  {screen.page?.hidden ? <span className="badge badge-hidden">Hidden from menus</span> : null}
                </td>
                <td>{screen.liveVersion > 0 ? `v${screen.liveVersion}` : 'Not live'}</td>
                <td>
                  v{screen.latestVersion}
                  {screen.latestVersion !== screen.liveVersion && <span className="badge badge-draft">Draft</span>}
                </td>
                <td>
                  {when(screen.updatedAt)} by {screen.updatedBy}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
