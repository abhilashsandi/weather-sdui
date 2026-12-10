import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@weather-sdui/design-tokens/tokens.css';
import '@weather-sdui/ui-web/styles.css';
import './modules.css';
import './globals.css';
import { Header } from '../src/header';
import { routes } from '../src/modules';

export const metadata: Metadata = { title: 'Weather SDUI' };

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
