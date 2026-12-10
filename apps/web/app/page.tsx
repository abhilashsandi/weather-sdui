import Link from 'next/link';
import { routes } from '../src/modules';

/** The start page lists what the installed modules offer. */
export default function Home() {
  return (
    <>
      <h1 className="page-title">Weather SDUI</h1>
      <p className="lead">A proof of concept for server-driven UI: each page below comes from a module, and the BFF builds its screen from a stored layout and live data.</p>
      <ul className="module-list">
        {routes.map((route) => (
          <li key={route.path}>
            <Link href={route.path}>{route.title}</Link>
          </li>
        ))}
      </ul>
    </>
  );
}
