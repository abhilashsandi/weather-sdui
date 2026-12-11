import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@weather-sdui/design-tokens/tokens.css';
import '@weather-sdui/ui-web/styles.css';
import './modules.css';
import './globals.css';
import { Header } from '../src/header';
import { routes } from '../src/modules';

/** Each page names itself first, so tabs, history and screen readers can tell pages apart. */
export const metadata: Metadata = { title: { default: 'Weather SDUI', template: '%s · Weather SDUI' } };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Header links={routes.map(({ path, title }) => ({ path, title }))} />
        <main>{children}</main>
      </body>
    </html>
  );
}
