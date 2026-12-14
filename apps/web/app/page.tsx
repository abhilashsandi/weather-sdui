import Link from 'next/link';
import { allowed, fetchMe, fetchPages } from '../src/bff';

/** The start page lists every page: the modules' own, then the ones published in the studio. */
export default async function Home() {
  const [me, pages] = await Promise.all([fetchMe(), fetchPages()]);
  return (
    <>
      <h1 className="page-title">Weather SDUI</h1>
      <p className="lead">A proof of concept for server-driven UI: each page below comes from a module or the studio, and the BFF builds its screen from a stored layout and live data.</p>
      <ul className="module-list">
        {pages.filter((route) => allowed(route, me)).map((route) => (
          <li key={route.path}>
            <Link href={route.path}>{route.title}</Link>
          </li>
        ))}
      </ul>
    </>
  );
}
