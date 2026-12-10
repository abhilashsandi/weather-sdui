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
      <h1 className="studio-title">Screens</h1>
      <p className="studio-lead">
        Each screen&apos;s layout is stored in the screen registry. Edit it as JSON, check it against live data, save a version,
        then publish it. The app shows the published version without a deploy.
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
                </td>
                <td>v{screen.liveVersion}</td>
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
