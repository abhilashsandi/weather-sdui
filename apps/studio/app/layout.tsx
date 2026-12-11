import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import '@weather-sdui/design-tokens/tokens.css';
import '@weather-sdui/ui-web/styles.css';
import './globals.css';

/** Each page names itself first: the screen list, or the screen being edited. */
export const metadata: Metadata = { title: { default: 'Screens · Screen studio', template: '%s · Screen studio' } };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="studio-header">
          <div className="studio-bar">
            <Link href="/" className="studio-wordmark">
              <span className="studio-mark" aria-hidden="true" />
              Screen studio
            </Link>
            <p className="studio-env">Local · one environment</p>
          </div>
        </header>
        <main className="studio-main">{children}</main>
      </body>
    </html>
  );
}
