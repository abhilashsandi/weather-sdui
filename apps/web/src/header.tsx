'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { PersonaSwitch } from './persona-switch';

/** The menu, built from the routes the modules declare that this person may open, and the persona switch. */
export function Header({ links, persona, personas }: { links: { path: string; title: string }[]; persona: string; personas: { id: string; label: string; description: string }[] }) {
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
        <PersonaSwitch persona={persona} personas={personas} />
      </div>
    </header>
  );
}
