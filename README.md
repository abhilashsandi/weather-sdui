# Weather SDUI

A proof of concept for server-driven UI. The BFF builds each screen from a **stored layout** (a
json-render spec saved as JSON in a database) and **live data** from an external adapter
(wttr.in). The website and an Expo mobile app draw the same screen JSON with Vercel's json-render:
React components on the web, React Native components on the phone. A **studio** edits the layouts as
JSON, previews them with live data, and publishes or rolls back a version without a deploy.
Gemini can propose a layout change from a request in words, which a person reviews and saves.

| Part | Technology |
| --- | --- |
| Website | Next.js 16 (App Router), React 19 |
| Mobile app | Expo SDK 58, React Native 0.88: the same screens, drawn with `@json-render/react-native` ([docs/mobile.md](docs/mobile.md)) |
| Screens | Vercel json-render (`@json-render/core`, `@json-render/react`, `@json-render/react-native`) |
| BFF | Hono for gateway jobs, Apollo Server for GraphQL, as a Federation 2 subgraph |
| Checks | Zod: adapter replies, the screen contract, inputs |
| Backend | `apps/core-stub`: a stand-in weather service with a REST API defined in OpenAPI; the BFF calls it through a generated client |
| Adapter | wttr.in, `https://wttr.in/{city}?format=j1`, inside the backend |
| Screen registry | DynamoDB (DynamoDB Local in Docker): every layout version, the live one, a change log |
| Studio | Next.js with CodeMirror: edit layout JSON, preview, save, publish, roll back |
| AI edits | Gemini (REST, structured output): describe a change, get a checked JSON Patch to review |
| Workspace | Nx + pnpm, TypeScript |
| Running | Docker Compose, or Node.js 24+ |

Taking over this project, or handing it to an AI agent? Start with
[docs/continue-prompt.md](docs/continue-prompt.md): where it stands, what is left, and a prompt to paste.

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
| `npm start` | Starts the weather backend (4300), the BFF (4200), the app (3200) and the studio (3300) together. Ctrl+C stops them |
| `npm run start:core`, `start:bff`, `start:web`, `start:studio` | Starts one of them, for one terminal each |
| `npm run dev` | The same, for work on the website or the studio: their own files update live. A change in `modules/`, `packages/` or a server needs `npm run build`; `npm run docker:dev` picks those up too |
| `npm run start:mobile` | Starts the mobile app with Expo: **w** for a browser, **a** for an Android emulator, **i** for the iOS simulator, or scan the QR code with Expo Go. Needs the BFF running ([docs/mobile.md](docs/mobile.md)) |
| `npm run mobile:web`, `mobile:web:build` | The mobile app in a browser, or built for the browser into `apps/mobile/dist-web` |
| `npm run check` | Type checks, unit tests and the boundary rules |
| `npm run coverage` | All unit tests together, with a coverage report: a summary in the terminal, details in `coverage/index.html` |
| `npm run lint` | The boundary rules alone: which apps, modules and packages may import which |
| `npm run schema:update` | Rewrites `contracts/graphql/bff.graphql` after an intended, additive GraphQL change |
| `npm run clients:generate` | Regenerates the typed client in `packages/api-clients` after a change to `contracts/openapi/` |
| `npm run e2e` | Browser tests, on the last build (run `npm run build` first), with a fake wttr.in and a fake Gemini, including the mobile app's browser version. Set `PW_CHANNEL=msedge` or `chrome` to use an installed browser |
| `npm run reset:local` | Deletes `.data/`, the screens kept without a database, so the next start loads the starting layouts |
| `npm run docker:up` | Builds and starts everything in Docker Compose, with DynamoDB Local |
| `npm run docker:dev` | Docker with live changes: save a file and the running apps pick it up, with no rebuild ([docs/docker.md](docs/docker.md#live-changes)). Ctrl+C stops it |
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

`npm run check` runs the type checks and unit tests, and `npm run e2e` the browser tests. After
changing a component's props, a feature's input rule or a screen's state, run `npm run schemas:update`:
it rewrites the generated JSON Schema files, including `contracts/screen/screen.schema.json` (every
component's props), and the tests fail when one is out of date.
Unit tests sit next to the code they test (`*.test.ts`), and the browser tests are in `e2e/tests`.
`npm run coverage` measures the unit tests only. It counts every source file, so code no unit test
reaches shows as 0%. On 11 December 2026 that was about 63% of lines; the website, studio and mobile
app had no unit tests and are covered only by the browser tests. The
browser tests use a fake wttr.in (`e2e/fake-wttr.mjs`) and a fake Gemini (`e2e/fake-gemini.mjs`),
so they never call the real services, and keep screens in memory. They include editing,
publishing and rolling back a layout in the studio, and asking Gemini. To also test the DynamoDB
registry, start DynamoDB Local (`docker compose up -d dynamodb`) and run
`DYNAMODB_ENDPOINT=http://localhost:8000 npx vitest run` in `packages/screen-registry`.

`e2e/tests/quality.spec.ts` checks what no single feature owns:

- **Page titles:** every page names itself first, such as "Weather · Weather SDUI".
- **Accessibility:** axe checks the website, the mobile app's browser version and the studio
  against WCAG 2.2 AA, before and after a button press. Axe finds only part of the problems, so
  keyboard and screen reader checks by a person are still needed.
- **Screenshots** of `weather.home`: on a wide and a phone-sized website, with a notice, and in the
  mobile app. They depend on the system's fonts, so each platform keeps its own in
  `e2e/tests/__screenshots__/<platform>`. After a change you meant to make, run
  `npx playwright test --update-snapshots` in `e2e` and check the new pictures in. Windows and Linux
  (for CI) screenshots are checked in. CI uploads the ones it takes, so a changed Linux picture can
  be downloaded from the run and checked in.
- **Web vitals:** a visit sends its Core Web Vitals, tagged with the screen and its version, and the
  BFF logs each one as `web vital` (see [docs/rendering.md](docs/rendering.md#web-vitals-from-real-visits)).
- **Page weight:** the weather page must stay within 200 KB of JavaScript and 300 KB in all, as
  sent. On 15 December 2026 it was 199 KB and 211 KB, so the next dependency will need a decision.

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
| `packages/ui-native/src/components/` | The same components for React Native, one per file, for the mobile app |
| `apps/mobile/src/App.tsx` | The mobile app: asks the BFF for the screen and draws it with `ui-native` |
| `modules/weather/screens/weather.home~expert.json` | A layout variant: the weather page for the Expert persona ([docs/personas.md](docs/personas.md)) |
| `apps/bff/src/auth/` | The demo sign-in: personas, and the signed token that carries one |
| `packages/ui-web/src/components/HourlyChart.tsx` | The hourly chart: a json-render component that draws points from the screen's state |

[docs/how-it-works.html](docs/how-it-works.html) puts it all on one illustrated page: what calls
what, how a screen is built, publishing, and every folder, with step-by-step walkthroughs to click
through. Download it and open it in a browser (GitHub shows HTML files as source).
[docs/architecture.md](docs/architecture.md) explains how it fits together, with diagrams, and
what every folder and file does ([Folder structure](docs/architecture.md#folder-structure)).
[docs/technologies.md](docs/technologies.md) explains each technology and how they work together,
such as Hono and Apollo Server. [docs/calls-and-merge.md](docs/calls-and-merge.md) follows real
requests and shows, step by step, how the stored layout is merged with live weather data.
[docs/registry-and-studio.md](docs/registry-and-studio.md) explains where layouts are stored, the
admin API, and the studio. [docs/mobile.md](docs/mobile.md) explains the mobile app and how to run
it in a browser, an emulator or on a phone. [docs/rendering.md](docs/rendering.md) explains how the
page updates after a button press, and the loading skeletons.
[docs/decision-trees.md](docs/decision-trees.md) helps choose an approach when adding something.
[docs/features.md](docs/features.md) explains features (weather by city, by zip code, by airport, by latitude and longitude), how
to add one or turn one off, and the plan and open questions for feature flags.
[docs/personas.md](docs/personas.md) explains personas: the demo sign-in, layout variants, parts and
pages only some people get, and the folders for them. [docs/add-a-page-or-api.md](docs/add-a-page-or-api.md)
is the step-by-step guide to adding a page or an API, and checking it in. [docs/pages.md](docs/pages.md) explains the
two ways to add a page: the page generator for a page with new data, and New page in the studio for
a page that shows data a module already loads, with no deploy.

## Folders

```
apps/web/              Next.js shell: routes and menu from the BFF's pages list, draws screens
apps/core-stub/        Weather backend stand-in: REST API from OpenAPI, the wttr.in adapter
apps/flags/            Feature flag service, on its own: OpenFeature's OFREP for the BFF, and its own page to switch flags
apps/bff/              Hono + Apollo host: loads modules, builds screens, /graphql, /admin/graphql, /health
apps/mobile/           Expo app: the same screens from the BFF, drawn with React Native
apps/studio/           Next.js studio: edit layout JSON, preview, save, publish, roll back, retire, ask Gemini
packages/api-clients/  Typed clients generated from contracts/openapi
packages/design-tokens/  Token names and their CSS values
packages/sdui-contract/  json-render catalog, actions, screen format, renderer versions, Zod checks
packages/sdui-renderer-core/  Checks a screen before drawing, runs its actions (no UI)
packages/screen-registry/  Layout versions (status, hash, minRenderer), live pointer, change log: DynamoDB, a file, or memory
packages/ui-web/       React components, json-render registry, screen renderer
packages/ui-native/    React Native components, json-render registry, screen renderer
modules/weather/       The weather module: GraphQL, screen data, screen layout, web and mobile entries
contracts/             The public GraphQL schema snapshot, the backend's OpenAPI contract, and the
                       generated screen JSON Schema
e2e/                   Playwright tests with a fake wttr.in and a fake Gemini
docs/                  Architecture, diagrams, and code reviews (docs/reviews/)
tools/generators/      Nx generator for a new page: npm run page:new -- <name> --module <module> [--static]
.github/               CI workflow and CODEOWNERS
.claude/               Coding-agent skills and settings (see "Working with coding agents")
```

The weather data is cached in memory for 10 minutes per city. Sign-in is a demo: "Signed in as"
picks a persona (Everyday or Expert), and the BFF signs it into a token that decides the layout
variant, the parts and the pages a person gets ([docs/personas.md](docs/personas.md)). There are no
passwords. The studio is protected only by a shared admin token and by
listening on this computer only (127.0.0.1 with `npm start`, ports bound to 127.0.0.1 in Docker).
Open it at http://localhost:3300: its admin calls accept only that origin.

## Working with coding agents

`AGENTS.md` at the root, and one in each app, the weather module and the contract package, tell
a coding agent the commands, the rules and what "done" means; the nearest one applies.
`CLAUDE.md` imports the root one for Claude Code.

Skills in `.claude/skills/` hold this repo's repeated workflows:

| Skill | For |
| --- | --- |
| `add-sdui-component` | A new component: contract, web, mobile, renderer version, tests |
| `add-feature` | A new feature of a module, such as search by airport code |
| `change-screen-layout` | Changing a layout file, with fallbacks for older apps |
| `graphql-change` | Changing the GraphQL schema without breaking clients |
| `renderer-compat-check` | What each supported renderer version gets from a running BFF: `node .claude/skills/renderer-compat-check/scripts/check.mjs` |
| `sdui-code-review` | Reviewing a change or the whole repo against these rules |

Skills from the libraries' own publishers (Vercel, json-render, Apollo, Nx, web quality, Sentry)
are pinned in `skills-lock.json`. Run `npx skills install` to fetch them; their folders are not
committed. The first whole-repo review, and what was fixed, is in
[docs/reviews/2026-12-12-whole-repo.md](docs/reviews/2026-12-12-whole-repo.md).
