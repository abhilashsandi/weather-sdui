import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@weather-sdui/design-tokens/tokens.css';
import '@weather-sdui/ui-web/styles.css';
import './modules.css';
import './globals.css';
import { allowed, fetchMe } from '../src/bff';
import { Header } from '../src/header';
import { routes } from '../src/modules';

/** Each page names itself first, so tabs, history and screen readers can tell pages apart. */
export const metadata: Metadata = { title: { default: 'Weather SDUI', template: '%s · Weather SDUI' } };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Menus show only the pages this person may open. The BFF checks again for each screen.
  const me = await fetchMe();
  return (
    <html lang="en">
      <body>
        <Header links={routes.filter((route) => allowed(route, me)).map(({ path, title }) => ({ path, title }))} persona={me.persona} personas={me.personas} />
        <main>{children}</main>
      </body>
    </html>
  );
}
