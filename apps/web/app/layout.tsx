import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@weather-sdui/design-tokens/tokens.css';
import '@weather-sdui/ui-web/styles.css';
import './modules.css';
import './globals.css';
import { allowed, fetchMe, fetchPages } from '../src/bff';
import { Header } from '../src/header';
import { PersonaMenu } from '../src/persona-menu';

/** Each page names itself first, so tabs, history and screen readers can tell pages apart. */
export const metadata: Metadata = { title: { default: 'Weather SDUI', template: '%s · Weather SDUI' } };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Menus show only the pages this person may open. The BFF checks again for each screen.
  const [me, pages] = await Promise.all([fetchMe(), fetchPages()]);
  return (
    <html lang="en">
      <body>
        <Header links={pages.filter((route) => allowed(route, me)).map(({ path, title }) => ({ path, title }))} account={<PersonaMenu persona={me.persona} personas={me.personas} />} />
        <main>{children}</main>
      </body>
    </html>
  );
}
