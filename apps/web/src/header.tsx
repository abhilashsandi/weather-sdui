'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';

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
            {/* The links keep the place from the address; without it (a page built ahead of time), plain links. */}
            <Suspense fallback={<Tabs links={links} query="" />}>
              <TabsWithPlace links={links} />
            </Suspense>
          </div>
        </nav>
      ) : null}
    </header>
  );
}

/**
 * The tabs, keeping the current address's query on links within the same section, such as
 * /weather and /weather/alerts. The weather pages put the place there (?by=airport&airport=DFW), so
 * moving between them keeps it: search once, and every weather page shows that place.
 */
function TabsWithPlace({ links }: { links: Props['links'] }) {
  return <Tabs links={links} query={useSearchParams().toString()} />;
}

/** The first part of a path, such as "weather" for /weather/alerts: pages of one section share it. */
const section = (path: string) => path.split('/')[1] ?? '';

function Tabs({ links, query }: { links: Props['links']; query: string }) {
  const path = usePathname();
  return links.map(({ path: href, title }) => {
    const current = path === href;
    const to = query && section(href) === section(path) ? `${href}?${query}` : href;
    return (
      // On a narrow screen the current page's tab may be off to the side: bring it into view.
      <Link key={href} href={to} ref={current ? (tab) => tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) : undefined} aria-current={current ? 'page' : undefined}>
        {title}
      </Link>
    );
  });
}
