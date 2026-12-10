'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** The menu, built from the routes the modules declare. */
export function Header({ links }: { links: { path: string; title: string }[] }) {
  const path = usePathname();
  return (
    <header className="site-header">
      <div className="site-bar">
        <Link href="/" className="wordmark">
          <span aria-hidden="true" className="brand-mark" />
          Weather SDUI
        </Link>
        <nav aria-label="Main navigation">
          {links.map(({ path: href, title }) => (
            <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>
              {title}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
