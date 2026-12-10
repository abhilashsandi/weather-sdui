# Weather SDUI

A proof of concept for server-driven UI. The BFF builds each screen from a **stored layout** (a
json-render spec saved as JSON in a database) and **live data** from an external adapter
(wttr.in), and the website draws it with Vercel's json-render. A **studio** edits the layouts as
JSON, previews them with live data, and publishes or rolls back a version without a deploy.
Gemini can propose a layout change from a request in words, which a person reviews and saves.

| Part | Technology |
| --- | --- |
| Website | Next.js 16 (App Router), React 19 |
| Screens | Vercel json-render (`@json-render/core`, `@json-render/react`) |
| BFF | Hono for gateway jobs, Apollo Server for GraphQL, as a Federation 2 subgraph |
| Checks | Zod: adapter replies, the screen contract, inputs |
| Adapter | wttr.in, `https://wttr.in/{city}?format=j1` |
| Screen registry | DynamoDB (DynamoDB Local in Docker): every layout version, the live one, a change log |
| Studio | Next.js with CodeMirror: edit layout JSON, preview, save, publish, roll back |
| AI edits | Gemini (REST, structured output): describe a change, get a checked JSON Patch to review |
| Workspace | Nx + pnpm, TypeScript |
| Running | Docker Compose, or Node.js 24+ |

## Run it

First, copy `.env.example` to `.env` (ignored by git). It holds the admin token shared by the BFF
and the studio, and the Gemini key for "Ask Gemini" in the studio:

- `GEMINI_API_KEY` takes the key itself, or the path of a file holding it.
- `GEMINI_API_KEY_FILE` is always a path, and also works with Docker. `.env.example` sets it to
  `../SDUI/gemini_key.txt`, the key kept in the SDUI repo, which is read and never copied.

Without a key, everything else works and the studio says AI edits are off.

### npm commands

Node.js 24 to 26. pnpm comes through npx; nothing is installed globally.

| Command | Does |
| --- | --- |
| `npm run setup` | Installs the packages and builds everything. Run it once, and after pulling changes |
| `npm start` | Starts the BFF (4200), the app (3200) and the studio (3300) together. Ctrl+C stops them |
| `npm run start:bff`, `start:web`, `start:studio` | Starts one of them, for one terminal each |
| `npm run dev` | The same, rebuilding as files change |
| `npm run check` | Type checks, unit tests and the boundary rules |
| `npm run lint` | The boundary rules alone: which apps, modules and packages may import which |
| `npm run schema:update` | Rewrites `contracts/graphql/bff.graphql` after an intended, additive GraphQL change |
| `npm run e2e` | Browser tests, with a fake wttr.in and a fake Gemini. Set `PW_CHANNEL=msedge` or `chrome` to use an installed browser |
| `npm run reset:local` | Deletes `.data/`, the screens kept without a database, so the next start loads the starting layouts |
| `npm run docker:up` | Builds and starts everything in Docker Compose, with DynamoDB Local |
| `npm run docker:tools` | The same, plus the database UI at http://localhost:8001 |
| `npm run docker:logs` | Follows the BFF's log |
| `npm run docker:down` | Stops the containers; layouts stay in the database volume |
| `npm run docker:reset` | Stops them and deletes the layouts |
| `npm run docker:cli:up`, `docker:cli:tools`, `docker:cli:down`, `docker:cli:reset` | The same with the docker CLI alone, without Compose (needs bash) |

Then open:

- http://localhost:3200/weather, the app;
- http://localhost:3300, the studio, to edit the weather screen's layout and publish it.

The BFF answers at http://localhost:4200/graphql, and the studio's admin API at
`/admin/graphql`. Docker and `npm start` use the same ports, so run one or the other.

**Where layouts are kept.** With Docker, in DynamoDB Local's volume. With `npm start`, without a
database, in `.data/screen-registry.json`, so studio edits survive restarts. See
[docs/registry-and-studio.md](docs/registry-and-studio.md#running-it) to use DynamoDB without
Docker, and [docs/docker.md](docs/docker.md) for the plain `docker run` commands, the database UI,
and Docker on a Mac without Docker Desktop.

## Check it

`npm run check` runs the type checks and unit tests, and `npm run e2e` the browser tests. The
browser tests use a fake wttr.in (`e2e/fake-wttr.mjs`) and a fake Gemini (`e2e/fake-gemini.mjs`),
so they never call the real services, and keep screens in memory. They include editing,
publishing and rolling back a layout in the studio, and asking Gemini. To also test the DynamoDB
registry, start DynamoDB Local (`docker compose up -d dynamodb`) and run
`DYNAMODB_ENDPOINT=http://localhost:8000 npx vitest run` in `packages/screen-registry`.

## What to look at

| File | What it shows |
| --- | --- |
| `modules/weather/screens/weather.home.json` | The starting layout: a json-render spec with no weather in it, loaded into the registry once |
| `packages/screen-registry/src/dynamo.ts` | Versions, the live pointer and the change log in DynamoDB |
| `apps/studio/src/editor/` | The studio: JSON editor, live preview, save, compare, publish, roll back |
| `apps/bff/src/admin/` | The studio's admin GraphQL API: schema and resolvers |
| `apps/bff/src/assistant/` | Asking Gemini for a change: the prompt, the client, JSON Patch, the checks |
| `modules/weather/bff/screen-data.ts` | The data merged into the layout's `state` |
| `apps/bff/src/screens/builder.ts` | The merge and the contract check |
| `apps/bff/src/screens/registry.ts` | Where screens are stored: DynamoDB, or a local file without a database |
| `apps/bff/src/app.ts` | Hono around Apollo Server; the middleware is in `src/http/` |
| `packages/sdui-contract/src/components/` | One file per component: its Zod props and description |
| `packages/sdui-contract/src/catalog.ts` | The json-render catalog, made with `defineCatalog` from those files |
| `packages/ui-web/src/components/` | One React component per file, registered with `defineRegistry` in `registry.tsx` |
| `packages/ui-web/src/components/HourlyChart.tsx` | The hourly chart: a json-render component that draws points from the screen's state |

[docs/architecture.md](docs/architecture.md) explains how it fits together, with diagrams, and
what every folder and file does ([Folder structure](docs/architecture.md#folder-structure)).
[docs/technologies.md](docs/technologies.md) explains each technology and how they work together,
such as Hono and Apollo Server. [docs/calls-and-merge.md](docs/calls-and-merge.md) follows real
requests and shows, step by step, how the stored layout is merged with live weather data.
[docs/registry-and-studio.md](docs/registry-and-studio.md) explains where layouts are stored, the
admin API, and the studio.

## Folders

```
apps/web/              Next.js shell: routes and menu from module.json, draws screens
apps/bff/              Hono + Apollo host: loads modules, builds screens, /graphql, /admin/graphql, /health
apps/studio/           Next.js studio: edit layout JSON, preview, save, publish, roll back, retire, ask Gemini
packages/design-tokens/  Token names and their CSS values
packages/sdui-contract/  json-render catalog, actions, screen format, renderer versions, Zod checks
packages/sdui-renderer-core/  Checks a screen before drawing, runs its actions (no UI)
packages/screen-registry/  Layout versions (status, hash, minRenderer), live pointer, change log: DynamoDB, a file, or memory
packages/ui-web/       React components, json-render registry, screen renderer
modules/weather/       The weather module: adapter, GraphQL, starting layout
contracts/graphql/      The public GraphQL schema snapshot; tests fail on breaking changes
e2e/                   Playwright tests with a fake wttr.in and a fake Gemini
docs/                  Architecture and diagrams
.github/               CI workflow and CODEOWNERS
```

The weather data is cached in memory for 10 minutes per city. There is no sign-in: every visitor
gets an anonymous session cookie, and the studio is protected only by a shared admin token and by
listening on this computer only.
