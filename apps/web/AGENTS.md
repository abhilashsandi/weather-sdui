# apps/web

The website: a Next.js App Router shell. Routes and the menu come from the BFF's `pages` query: each module's `module.json`, then the pages published in the studio (`fetchPages` in `src/bff.ts`; the modules' own routes if the BFF does not answer). Mutations send `x-sdui-page` with the screen shown. The header (`src/header.tsx`) has two rows: the account menu (`src/persona-menu.tsx`, a popover and a plain form, no JavaScript), then the page tabs. The page weight budget is 200 KB of JavaScript, and the site is close to it: prefer HTML and CSS to new client code. `app/[...path]/page.tsx` fetches the screen on the server (`src/bff.ts`) and draws it with `@weather-sdui/ui-web`.

- **The browser talks only to this site.** `app/api/graphql/route.ts` forwards to the BFF with a fixed list of headers. Keep that list short. Never expose `BFF_URL` to the browser.
- **Rendering:**
  - Server components fetch.
  - Client components only where state or events need them (`'use client'`).
  - Follow `vercel-react-best-practices`: no request waterfalls, keep bundles small.
- **Budget:** the weather page must stay within 200 KB of JavaScript and 300 KB in all. `e2e/tests/quality.spec.ts` checks this, so justify every new dependency.
- **Styles:**
  - Global styles come from design tokens only.
  - A component's styles live in `packages/ui-web/src/styles.css`, not here.
- **Accessibility:**
  - Every page passes axe (WCAG 2.2 AA) in the e2e tests.
  - Every page has its own title, such as "Weather · Weather SDUI".
- **Tests:** browser tests only (`npm run e2e`). A new page is added to `quality.spec.ts`.
