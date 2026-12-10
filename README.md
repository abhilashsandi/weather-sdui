# Weather SDUI

A proof of concept for server-driven UI. The BFF builds each screen from a **stored layout** (a
json-render spec saved as JSON) and **live data** from an external adapter (wttr.in), and the
website draws it with Vercel's json-render.

| Part | Technology |
| --- | --- |
| Website | Next.js 16 (App Router), React 19 |
| Screens | Vercel json-render (`@json-render/core`, `@json-render/react`) |
| BFF | Hono for gateway jobs, Apollo Server for GraphQL, as a Federation 2 subgraph |
| Checks | Zod: adapter replies, the screen contract, inputs |
| Adapter | wttr.in, `https://wttr.in/{city}?format=j1` |
| Workspace | Nx + pnpm, TypeScript |
| Running | Docker Compose, or Node.js 24+ |

## Run it

With Docker:

```
docker compose up -d --build
```

Then open http://localhost:3200/weather. The BFF answers at http://localhost:4200/graphql.

Without Docker (Node.js 24 or newer; pnpm through npx, nothing installed globally):

```
npx pnpm@12.26.0 install
npx nx run-many -t build
node apps/bff/dist/server.js
```

and in a second terminal:

```
cd apps/web
npx next start -p 3200
```

## Check it

```
npx nx run-many -t typecheck test
cd e2e
PW_CHANNEL=msedge npx playwright test
```

The browser tests use a fake wttr.in (`e2e/fake-wttr.mjs`), so they never call the real
service. Set `PW_CHANNEL` to `chrome`, or leave it out to use Playwright's own browser.

## What to look at

| File | What it shows |
| --- | --- |
| `modules/weather/screens/weather.home.json` | The stored layout: a json-render spec with no weather in it. Edit it and reload: the BFF reads it on each request |
| `modules/weather/src/bff/screen-data.ts` | The data merged into the layout's `state` |
| `apps/bff/src/screens.ts` | The merge and the contract check |
| `apps/bff/src/screen-store.ts` | Where layouts come from: files today, a database later |
| `apps/bff/src/app.ts` | Hono around Apollo Server |
| `packages/sdui-contract/src/catalog.ts` | The json-render catalog, made with `defineCatalog` |
| `packages/ui-web/src/registry.tsx` | The React components, registered with `defineRegistry` |
| `modules/weather/src/web/HourlyChart.tsx` | A hand-built widget that asks GraphQL for its own data |

[docs/architecture.md](docs/architecture.md) explains how it fits together, with diagrams, and
what every folder and file does ([Folder structure](docs/architecture.md#folder-structure)).
[docs/technologies.md](docs/technologies.md) explains each technology and how they work together,
such as Hono and Apollo Server. [docs/calls-and-merge.md](docs/calls-and-merge.md) follows real
requests and shows, step by step, how the stored layout is merged with live weather data.

## Folders

```
apps/web/              Next.js shell: routes and menu from module.json, draws screens
apps/bff/              Hono + Apollo host: loads modules, builds screens, /graphql, /health
packages/design-tokens/  Token names and their CSS values
packages/sdui-contract/  json-render catalog, actions, screen format, Zod checks
packages/sdui-renderer-core/  Checks a screen before drawing, runs its actions (no UI)
packages/ui-web/       React components, json-render registry, screen renderer
modules/weather/       The weather module: adapter, GraphQL, stored screen, widget
e2e/                   Playwright tests with a fake wttr.in
docs/                  Architecture and diagrams
```

The weather data is cached in memory for 10 minutes per city. There is no sign-in: every visitor
gets an anonymous session cookie.
