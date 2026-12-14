'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { PersonaSwitch } from './persona-switch';

/** The menu: the pages this person may open, from the modules and the studio, and the persona switch. The header itself is fixed code. */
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
