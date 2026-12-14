'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

interface Props {
  links: { path: string; title: string }[];
  /** The account menu, drawn on the server. */
  account: ReactNode;
}

/**
 * The header, in two rows. The bar: the wordmark, and the account menu (the persona). The tabs:
 * the pages this person may open, from the modules and the studio. The tabs scroll sideways when
 * there are more than fit, so a page published in the studio always has room. The header itself
 * is fixed code; only its links come from the BFF.
 */
export function Header({ links, account }: Props) {
  const path = usePathname();

  return (
    <header className="site-header">
      <div className="site-bar">
        <Link href="/" className="wordmark">
          <span aria-hidden="true" className="brand-mark" />
          Weather SDUI
        </Link>
        {account}
      </div>
      {links.length > 0 ? (
        <nav className="site-tabs" aria-label="Main navigation">
          <div className="site-tabs-row">
            {links.map(({ path: href, title }) => {
              const current = path === href;
              return (
                // On a narrow screen the current page's tab may be off to the side: bring it into view.
                <Link key={href} href={href} ref={current ? (tab) => tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) : undefined} aria-current={current ? 'page' : undefined}>
                  {title}
                </Link>
              );
            })}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
