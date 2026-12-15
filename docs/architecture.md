# Architecture

How the parts fit together. For what each technology does and how they connect, such as Hono
and Apollo Server, see [technologies.md](technologies.md). For the calls and the JSON at each
step, including how the layout is merged with live data, see [calls-and-merge.md](calls-and-merge.md).
For how the page updates and loads, see [rendering.md](rendering.md), and for which approach to choose,
[decision-trees.md](decision-trees.md). For where layouts are stored and how the studio edits them, see
[registry-and-studio.md](registry-and-studio.md).

## Layers

![Architecture](diagrams/architecture.png)

| Layer | Here |
| --- | --- |
| Experience | `apps/web`: Next.js. It renders each page on the server, then json-render takes over in the browser. `apps/mobile`: an Expo app that draws the same screens with React Native ([mobile.md](mobile.md)). `apps/studio`: edits the stored layouts |
| Platform orchestration: BFF / API gateway | `apps/bff`: Hono does the gateway jobs (session cookie, rate limit, routing, health, web vitals, the admin token). Apollo Server answers GraphQL at `/graphql`, and a second one the studio's admin API at `/admin/graphql` |
| Screen registry | `packages/screen-registry`: layout versions in DynamoDB |
| AI | `apps/bff/src/assistant`: Gemini proposes layout changes for the studio; the BFF checks them |
| BFF module | `modules/weather/bff`: GraphQL types and resolvers, and the screen's data. It gets weather from the backend through a client generated from its OpenAPI contract (`packages/api-clients`) |
| Domain service | `apps/core-stub`: a stand-in for the weather backend. A REST API (`GET /v1/weather`) defined in `contracts/openapi/weather-core.yaml`, answering in its own canonical model |
| Integration abstraction | `apps/core-stub/src/adapters/wttr`: the partner adapter. Calls wttr.in, checks the reply with Zod, maps it to the canonical model |
| Feature flags | `apps/flags`: a flag service speaking OpenFeature's OFREP; the BFF asks it through the OpenFeature SDK, per request ([features.md](features.md#feature-flags)) |

The browser only talks to the website. `apps/web/app/api/graphql/route.ts` passes its GraphQL
calls to the BFF, whose address is read at run time (`BFF_URL`). The mobile app has no server of
its own, so it calls the BFF's `/graphql` directly (`EXPO_PUBLIC_BFF_URL`).

## A screen: stored layout plus data

![Screen merge](diagrams/screen-merge.png)

1. **The layout is stored, without data,** in the screen registry (DynamoDB). It starts as
   `modules/weather/screens/weather.home.json` and is edited in the studio. It is a json-render spec: `root`, `elements` and starting `state`. Text that depends on the weather reads
   it from state, for example `{ "$state": "/weather/temperature" }`. Sections show or hide with
   json-render's `visible`, for example `{ "$state": "/status", "eq": "ok" }`.
2. **The BFF picks a version for the app's renderer** through a screen store, which keeps it for
   30 seconds (`createRegistryStore`): the live version if the app's renderer can draw it, else
   the newest older published version it can draw, else "update required". Drafts and retired
   versions are never shown. See
   [registry-and-studio.md](registry-and-studio.md).
3. **The module supplies the data.** `weatherHome` gets the weather and turns it into text ready to
   show ("62°F", "Sunny, feels like 54°F") plus a `status`.
4. **The BFF merges them.** It puts the data into the layout's `state` and checks the whole screen
   against the contract with Zod before sending it.
5. **json-render draws it,** filling in each `$state` and applying `visible`.

So the layout can change without a code change or a deploy, and the data can change without
touching the layout.

### The screen format

A screen is `{ schemaVersion, screenId, rev, maxAgeSec, params, source, spec }`. `spec` is a
json-render spec, unchanged. The contract (`packages/sdui-contract`) uses json-render's
`defineCatalog`, and the web components use `defineRegistry`.

It allows a subset of json-render, on purpose:

| Allowed | Not allowed |
| --- | --- |
| `{ "$state": path }` in display text, and in mutation variables | `$computed`, `$template`, `$cond` and other expressions |
| `{ "$bindState": path }` as a text field's value | `repeat` and `watch` |
| `visible` with one path: truthy, `not`, `eq` or `neq` | `$and`, `$or`, comparisons |
| Actions `navigate`, `toast` and `callMutation` | json-render's built-in actions, such as `setState`, and `confirm` |

State paths are plain names only, so a screen cannot reach an object prototype. The client
checks every screen again before drawing it (`sanitizeSpec`): it draws a component's fallback
when it does not know the component, leaves out unknown components with no fallback it knows,
drops props it does not know, and stops loops. An element whose known props are invalid is left
out with its children (`node_invalid`), and so is an invalid action. Renderer versions track components and
props, not values, so add a new prop rather than a new allowed value (such as a new spacing token).

## Opening a page

![Page load](diagrams/page-load.png)

## Pressing a button

![Button click](diagrams/button-click.png)

`callMutation` names a GraphQL mutation that a module registered, with its variables. The reply is
an `ActionReply`: a new screen, a message, or both. Expected failures (an unknown city, the
service down) come back as a screen with a notice, not as GraphQL errors.

The new screen updates the one on the page in place, and skeletons cover the data while the reply is
on its way. See [rendering.md](rendering.md).

## The hourly chart, also from the screen JSON

The whole page is server-driven, the chart included. `HourlyChart` is a catalog component like
the others: the layout places it, and its points come from state.

```json
"hourly": {
  "type": "HourlyChart",
  "props": { "title": "Today, hour by hour", "unit": { "$state": "/weather/unit" }, "hours": { "$state": "/weather/hourly" } },
  "visible": { "$state": "/status", "eq": "ok" }
}
```

- The weather module puts `hourly` into state as **numbers** (`{ time, temperature, rainChance,
  description }`), in the unit asked for, because the chart scales them. Other text stays ready to
  show.
- The contract allows the points written into the layout or read from state, at most 24 of them.
  The component checks the values it gets again before drawing, because state comes from data.
- Changing the city is one call: the mutation's new screen carries the chart's points too.
- The studio can move, retitle or remove the chart like any other element.

### Data for hand-built screens

A part that is not server-driven can still ask GraphQL for typed data, through the same BFF:

```graphql
query { weather(city: "Dallas", units: F) { ... on WeatherReport { hours { time temperature } } } }
```

`weather` returns a union, `WeatherReport | WeatherUnavailable`, so failures are typed. Nothing on
the weather page uses it now; it is there for hand-built screens and for agents. A module can
still add hand-built parts as `widgets` in `module.json`; the website draws them below the screen.

## Modules

![Folders](diagrams/folders.png)

A module brings everything for its area, and the apps load it without knowing it:

| In `modules/weather` | Used by |
| --- | --- |
| `module.json`: id, routes, screen per route, hand-built widgets if any, its features | The BFF's `pages` list, which both apps' menus and routes come from |
| `features/<name>/`: one feature each, with `feature.json` and its input rule ([features.md](features.md)) | The BFF |
| `screens/*.json`: starting layouts | Loaded into the screen registry when the BFF starts, once per screen |
| `bff/`: GraphQL types, resolvers, screen data, adapter | The BFF |
| `web/`: mutation documents, and any hand-built widgets | The website |

Each app names its modules in one place: `apps/bff/src/modules.ts`, and
`apps/web/src/modules.ts` with `apps/web/app/modules.css`.

## Folder structure

The workspace has three kinds of folders. **apps** are what runs and is deployed. **packages**
are shared code with no business logic. **modules** are business areas that plug into the apps.

```
weather-sdui/
├─ apps/
│  ├─ bff/                     The BFF: Hono + Apollo Server, port 4200
│  ├─ mobile/                  The mobile app: Expo, React Native
│  ├─ core-stub/               The weather backend stand-in: REST, the wttr.in adapter, port 4300
│  ├─ flags/                   The feature flag service: OFREP and an admin API, port 4400
│  ├─ studio/                  The screen studio: Next.js, port 3300
│  └─ web/                     The website: Next.js, port 3200
├─ packages/
│  ├─ api-clients/             Typed clients generated from the OpenAPI contracts
│  ├─ design-tokens/           Token names and their CSS values
│  ├─ sdui-contract/           What a screen may contain, and its checks
│  ├─ sdui-renderer-core/      Checks a screen before drawing it, runs its actions (no UI)
│  ├─ screen-registry/         Layout versions, live pointer, change log: DynamoDB, file or memory
│  ├─ ui-native/               React Native components, json-render registry, screen renderer
│  └─ ui-web/                  React components, json-render registry, screen renderer
├─ modules/
│  └─ weather/                 The weather area: adapter, GraphQL, starting layout
├─ contracts/
│  ├─ graphql/bff.graphql      The public GraphQL schema; tests fail on a breaking change to it
│  ├─ openapi/weather-core.yaml  The weather backend's REST API; the client is generated from it
│  └─ screen/screen.schema.json  Generated: a screen layout and every component's props, as JSON Schema
├─ e2e/                        Browser tests against a fake wttr.in and a fake Gemini
├─ docs/                       This document and its diagrams
├─ .github/                    CODEOWNERS, and the CI workflow run on every pull request
├─ eslint.config.mjs           The module-boundary rule
├─ Dockerfile, docker-compose.yml
├─ docker/no-gemini-key       An empty file: Compose's default Gemini key, which leaves AI edits off
├─ scripts/                   docker-up.sh and docker-down.sh: the same containers without Compose
├─ .env.example               Local settings to copy to .env: the Gemini key file, the admin token
├─ nx.json                     Nx: build order, caching
├─ pnpm-workspace.yaml         The workspace's folders, and every external version
└─ tsconfig.base.json          TypeScript settings shared by all
```

Each package and module has its own `package.json`, a `tsconfig.json` for type checking and a
`tsconfig.build.json` that compiles `src` into `dist`. Two exceptions: `apps/mobile` and
`packages/ui-native` are compiled by Expo's bundler (Metro), so they have no build step. Nx reads the dependencies between them,
so `nx run-many -t build` builds the contract before the code that uses it.

### apps/bff: the BFF host

```
apps/bff/src/
├─ server.ts            Opens the screen registry, loads the starting layouts, starts on port 4200
├─ app.ts               Puts the app together: middleware, /health, /vitals, /graphql, /admin/graphql
├─ modules.ts           The modules this BFF serves: the only place a module is named
├─ auth/                The demo sign-in (docs/personas.md)
│  ├─ personas.ts       Everyday and Expert: the layout variants to try and the permissions of each
│  └─ token.ts          Issues and reads the signed token
├─ http/                Hono middleware, one job per file
│  ├─ env.ts            What the middleware puts on each request
│  ├─ session.ts        The session: a guest, or the persona in a signed token; POST /auth/sign-in and /auth/sign-out
│  ├─ rate-limit.ts     Requests per minute for one session
│  ├─ admin-auth.ts     The admin token check for /admin/*
│  ├─ vitals.ts         Checks and logs web vitals from real visits
│  └─ graphql.ts        Hands a request to an Apollo Server and replies through Hono
├─ graphql/             The app's GraphQL
│  ├─ schema.ts         The host's part (Screen, ActionReply, screen(id), pages, JSON), joined with the modules' parts into one Federation 2 subgraph
│  ├─ context.ts        Each request's context: request id, session, logger, module contexts, screen()
│  ├─ limits.ts         Refuses queries nested more than 8 levels
│  └─ schema.test.ts    Fails on a breaking change against contracts/graphql/bff.graphql
├─ screens/             Building screens
│  ├─ builder.ts        Finds the owning module, takes the picked version, merges in its data, checks the result; the studio's preview uses the same merge
│  ├─ pages.ts          The pages list (modules' routes, then published studio pages) and the checks on a studio page
│  ├─ store.ts          Picks the version for the app's renderer, through a short cache cleared on publish and retire
│  ├─ registry.ts       Picks the storage: DynamoDB, a local file, or memory
│  └─ files.test.ts     Checks every module screen file against the contract and the supported renderers
├─ admin/               The studio's admin API at /admin/graphql
│  ├─ schema.ts         Its types and operations
│  ├─ resolvers.ts      Screens, versions, change log, preview, data sources, create, hide, take down and delete pages, save draft, publish, propose change
│  └─ index.ts          Its own Apollo Server
├─ assistant/           Asking Gemini for a layout change
│  ├─ config.ts         Gemini from the environment: key, models, limit
│  ├─ gemini.ts         generateContent over REST with structured output; busy models fall back
│  ├─ prompt.ts         The rules, the catalog as JSON Schema, the layout, the data path names
│  ├─ patch.ts          JSON Patch, limited to /spec
│  └─ index.ts          Propose: ask, apply, check, ask once more if refused
└─ *.test.ts            Tests next to the code they cover; app.test.ts calls the whole app in memory with a fake weather service
```

### apps/web: the website

| File | What it does |
| --- | --- |
| `app/layout.tsx` | The page frame and menu. Loads the token, component and module styles |
| `app/page.tsx` | The start page: lists every page, the modules' and the studio's |
| `app/[...path]/page.tsx` | Every page. Finds the route in the BFF's `pages` list (the modules' `module.json` and the pages published in the studio), asks the BFF for its screen, renders it on the server |
| `app/api/graphql/route.ts` | Passes the browser's GraphQL calls to the BFF, whose address is read at run time |
| `app/api/vitals/route.ts` | Passes the browser's web vitals to the BFF's `/vitals` |
| `app/error.tsx`, `app/not-found.tsx` | What shows when the BFF does not answer, or the page does not exist |
| `app/globals.css`, `app/modules.css` | Page styles, and each module's styles |
| `src/module-page.tsx` | Draws the screen, runs its actions (navigate, toast, GraphQL mutations), shows the module's widgets |
| `src/bff.ts` | Asks the BFF for a screen, who is signed in, and the pages list, on the server |
| `src/web-vitals.tsx` | Sends each Core Web Vital of a visit, with the screen id and version |
| `src/header.tsx` | The fixed header, in two rows: the wordmark and the account menu, then a tab for each page this person may open (from the BFF), scrolling sideways when they do not fit |
| `src/persona-menu.tsx` | The account menu: avatar and persona, opening a popover with a form button per persona. No JavaScript |
| `src/modules.ts` | The list of modules this site shows: the only place a module is named |
| `next.config.ts` | Next.js settings for the workspace |

### apps/flags: the feature flag service

```
apps/flags/src/
├─ app.ts          POST /ofrep/v1/evaluate/flags/{key} (OFREP, for OpenFeature); its page at /, and /admin, behind FLAGS_ADMIN_TOKEN
├─ page.ts         The page: flags in groups, each with On, App default and Off, and the recent changes. Plain HTML
├─ store.ts        The flags and their change log, in memory and a JSON file
├─ server.ts       Starts it on port 4400
└─ flags.test.ts   OpenFeature's own SDK and OFREP provider against the service; the page
apps/flags/flags.json  The flags it knows, with titles and groups, for its page
```

### apps/core-stub: the weather backend stand-in

```
apps/core-stub/src/
├─ app.ts                  GET /v1/weather?city=... and /health, typed from the OpenAPI contract
├─ server.ts               Starts it on port 4300
├─ city.ts                 Checks the city name
├─ adapters/wttr/          The partner adapter
│  ├─ client.ts            Calls wttr.in, with a timeout and one retry
│  ├─ schema.ts            Zod check of wttr.in's reply: every field it sends
│  ├─ map.ts               Turns it into the canonical model (WeatherReport), every reading under its own names
│  └─ fixtures/dallas.json A real wttr.in reply, for tests
└─ core.test.ts            The adapter, and every answer checked against the contract's schemas
```

It stands in for a backend domain service: the BFF never calls the partner itself, and nothing
upstream sees wttr.in's field names. A real backend would replace it behind the same contract.

### packages/api-clients: generated clients

`src/generated/weather-core.ts` is generated from `contracts/openapi/weather-core.yaml` by
`openapi-typescript` (`npm run clients:generate`); `src/weather-core.ts` wraps it with
`openapi-fetch`, so paths, query parameters and answers are checked by TypeScript. Its tests fail
when the contract is not valid OpenAPI or the generated file is out of date.

### apps/studio: the screen studio

```
apps/studio/
├─ app/
│  ├─ page.tsx                 The list of screens, from the admin API
│  ├─ screens/[id]/page.tsx    One screen's page, loaded on the server
│  ├─ pages/new/page.tsx       New page: a route and a data source, saved as a draft
│  └─ api/admin/route.ts       Passes the editor's calls to /admin/graphql, adding the admin token, which the browser never sees
└─ src/
   ├─ admin.ts                 The admin API calls and documents, from the server and from the browser
   ├─ NewPageForm.tsx          The New page form: title, data source, address, screen id, where to start
   └─ editor/
      ├─ ScreenEditor.tsx      The page's state and actions: save, publish, roll back, reload, ask Gemini
      ├─ AssistantBox.tsx      "Ask Gemini": describe a change, propose it
      ├─ LayoutPane.tsx        The JSON, the note, Save, Compare, and the problems
      ├─ JsonEditor.tsx        CodeMirror for JSON
      ├─ usePreview.ts         Checks the layout and fills it with live data as you type
      ├─ PreviewPane.tsx       The app's own renderer, drawing that preview
      ├─ VersionsTable.tsx     Versions with Open, Compare, Publish and Roll back
      ├─ DiffView.tsx          The line-by-line comparison of two versions
      ├─ ChangeLog.tsx         Who did what
      └─ StatusLine.tsx        The result of the last action
```

### packages: shared, no business logic

| Package | File | What it does |
| --- | --- | --- |
| `design-tokens` | `src/index.ts` | The token names a screen may use: spaces, tones, emphasis |
| | `src/tokens.css` | Their values for the web, as CSS variables |
| | `src/values.ts` | The same values as numbers and colours, for React Native; a test keeps them equal to the CSS |
| `sdui-contract` | `src/components/*.ts` | One file per component: its Zod props, description, and whether it holds children |
| | `src/catalog.ts` | The json-render catalog, made with `defineCatalog` from those files |
| | `src/actions.ts` | The actions (`navigate`, `toast`, `callMutation`) and their params |
| | `src/state.ts` | `$state`, `$bindState` and `visible`, limited to safe forms |
| | `src/screen.ts` | The screen format, the stored layout format (`ScreenTemplate`, with a studio page's `page` block), and the checks |
| | `src/graph.ts` | Checks that the elements form a tree, so nothing loops |
| | `src/renderer.ts` | The renderer version (semver), the supported versions, and `minRendererFor`: the oldest renderer that draws a spec |
| | `src/json-schema.ts` | Writes `contracts/screen/screen.schema.json` from the Zod component schema, for other languages and tools |
| | `src/modules.ts` | What a module provides: `module.json`'s shape and the BFF module interface |
| `sdui-renderer-core` | `src/sanitize.ts` | Before drawing, swaps in fallbacks, leaves out what this app cannot draw, drops unknown props and stops loops |
| | `src/session.ts`, `src/hourly-chart.ts` | What both `ScreenRenderer`s keep while a screen is shown, and where everything on the chart goes. No React here: the two apps have their own copies of it |
| | `src/actions.ts` | json-render's action handlers: check params, then call the app |
| `ui-web` | `src/components/*.tsx` | One React component per catalog type, typed from the catalog, including `HourlyChart` |
| | `src/registry.tsx` | Registers them with `defineRegistry`, which fails the build if one is missing |
| | `src/ScreenRenderer.tsx` | Draws a screen with json-render's `JSONUIProvider` and `Renderer` |
| | `src/modules.ts` | What a module provides to the website: mutations and widgets |
| | `src/styles.css` | The components' styles, from token variables only |
| `ui-native` | `src/components/*.tsx` | One React Native component per catalog type, the same types as `ui-web` |
| | `src/registry.tsx`, `src/ScreenRenderer.tsx` | The same as in `ui-web`, with `@json-render/react-native` |
| | `src/theme.ts`, `src/modules.ts` | Shared styles from the tokens; what a module provides to the mobile app |
| `screen-registry` | `src/types.ts` | The `ScreenRegistry` interface: live, versions, create, save, publish, unpublish, retire, remove, audit, seed |
| | `src/dynamo.ts` | The registry in DynamoDB: one table, a partition per screen |
| | `src/file.ts` | The same in one local JSON file, for running without a database |
| | `src/memory.ts` | The same in memory, for tests; the file version builds on it |
| | `src/seed.ts`, `src/cache.ts` | Screen files into the registry (new screens live, changed files as drafts); the short caches |

### modules/weather: one business area

```
modules/weather/
├─ module.json                 id, routes (a route may say "requires": a permission, or "flag": a feature flag that shows it), screen per route, widgets, features
├─ screens/
│  ├─ weather.home.json        The shared layout as a file: new screens go live, changes become drafts
│  ├─ weather.home~expert.json The Expert persona's variant of it (docs/personas.md)
│  ├─ weather.station.json     Station readings: a page only for people with weather.station
│  ├─ weather.alerts.json      Weather alerts, behind the flag weather-page-alerts
│  ├─ weather.outlook.json     3-day outlook, behind the flag weather-page-outlook
│  └─ weather.about.json       About, static, behind the flag weather-page-about (off until turned on)
├─ schemas/
│  ├─ weather.home.state.schema.json     Generated: the data the layout and its variants may read
│  └─ weather.station.state.schema.json  Generated: the station page's data
├─ features/                   One folder per feature (docs/features.md)
│  ├─ by-city/                 feature.json, the City rule (input.ts), input.schema.json
│  └─ by-zip/                  The same, for 5-digit US zip codes
├─ bff/                        Used by the BFF
│  ├─ fixtures/dallas-report.json  The backend's answer for Dallas, for tests
│  ├─ source.ts                WeatherSource: the backend's generated client behind a 10-minute cache
│  ├─ input.ts                 The units; each feature's own rule is in its folder
│  ├─ state.ts                 The screen's state in Zod, which the state schema is written from
│  ├─ screen-data.ts           The data for weather.home, as text ready to show, for the chosen feature
│  ├─ schemas.ts               Writes the JSON Schema files (npm run schemas:update)
│  ├─ schema.ts                The module's GraphQL types, Query and Mutation fields
│  ├─ resolvers.ts             Answers them
│  └─ index.ts                 The BFF module: everything above, for apps/bff
├─ web/                        Used by the website
│  ├─ mutations.ts             The GraphQL documents the screen's buttons may run
│  ├─ web.css                  Styles for hand-built parts (none now)
│  └─ index.ts                 The web module: everything above, for apps/web
└─ mobile/                     Used by the mobile app
   └─ index.ts                 The manifest and the same mutation documents, for apps/mobile
```

Each part of a module sits at its root, side by side: `screens/` (data), `bff/` (code the BFF
loads), `web/` (code the website loads), `mobile/` (what the mobile app loads), and
`module.json`. A module could add `agent-tools/` the same way. The build compiles `bff/`, `web/`,
`mobile/` and `features/` into `dist/`;
`screens/`, `schemas/` and `module.json` are data and are read as they are, with no build step.

### Dependency rules

| From | May use | Must not use |
| --- | --- | --- |
| `apps/*` | `packages/*`, `modules/*` | Another app |
| `modules/*` | `packages/*` | Another module |
| `packages/*` | Other packages | `apps/*`, `modules/*` |
| `sdui-contract`, `sdui-renderer-core`, `design-tokens` | Each other, json-render, Zod | React components or the DOM, so the mobile app shares them |
| The website and widgets | GraphQL through `/api/graphql` | The adapter or wttr.in directly |
| The mobile app | GraphQL at the BFF's `/graphql` | The backend, the adapter or wttr.in directly |

`npm run lint` enforces them with Nx's module-boundary rule (`eslint.config.mjs`): each
project's `package.json` carries tags (`type:app`, `type:module`, `type:package`, and
`scope:no-react` for the contract, renderer core, tokens and registry), and lint fails on an import
that breaks the table. An import of a package a project does not declare fails earlier: pnpm does
not resolve it. `.github/CODEOWNERS` names who reviews each folder.

### Adding a component

1. `packages/sdui-contract/src/components/<name>.ts`: its Zod props, description, and `since`,
   the renderer version that first draws it; then add it to `components/index.ts`. Raise
   `RENDERER_VERSION` in `src/renderer.ts` and add it to `SUPPORTED_RENDERERS`. Run
   `npm run schemas:update` so `contracts/screen/screen.schema.json` includes it.
   Add its example to `src/studio/examples.ts`, which the studio's **Add a component** inserts.
2. `packages/ui-web/src/components/<Name>.tsx`: its React component, then add it to
   `components/index.ts`. TypeScript fails until both sides have it.
3. Its styles in `packages/ui-web/src/styles.css`, from token variables only.
4. `packages/ui-native/src/components/<Name>.tsx`: the same for React Native, with styles from
   `design-tokens`' values, then add it to that `components/index.ts`. TypeScript fails until
   the mobile app has it too.

If it shows data, let skeletons cover it: see
[rendering.md](rendering.md#a-new-component-that-shows-data).

### Giving a component a fallback

A layout can say what an older app draws instead of an element, in the element's `fallback`:
another component, with its own props, and maybe its own fallback (at most three).

```json
"hourly": {
  "type": "HourlyChart",
  "props": { "title": "Today, hour by hour", "unit": { "$state": "/weather/unit" }, "hours": { "$state": "/weather/hourly" } },
  "visible": { "$state": "/status", "eq": "ok" },
  "fallback": { "type": "Text", "props": { "text": "Update the app to see the weather hour by hour.", "tone": "muted" } }
}
```

- Each fallback must be drawable by an older renderer than what it replaces; saving refuses one
  that is not. It replaces only the component: the element's place, `visible`, actions and
  children stay.
- `minRenderer` counts the oldest renderer along each chain, so a layout with fallbacks reaches
  older apps instead of sending them an older version. `weather.home` needs only 1.0.0: the hourly
  chart falls back to a line of text, and the "Search by" choice to "Search by city name."
- The BFF swaps in the fallback for each app's renderer version and removes `fallback` before
  sending (`specFor` in the contract), so apps never need to read it. If a screen still reaches an
  app with a part it cannot draw, the app draws that part's fallback (`node_fallback` in its
  telemetry).

### Adding or changing a prop

- **A new prop** must be optional, with a default that looks right when it is left out. Record
  the renderer version that first understands it in the component's `propsSince`, such as
  `propsSince: { icon: '1.3.0' }`, and raise `RENDERER_VERSION`. A layout that sets the prop then
  needs that renderer: older apps are served an older version, or asked to update.
- **If an older app gets it anyway** (a stale cache, a bug), it draws the element without the
  prop and reports `prop_ignored`, instead of dropping the element. The server still refuses an
  unknown prop when a layout is saved, so a typo is caught.
- **Changing what a prop means, or removing one,** is a new component, such as `ChartV2`. Keep
  the old one until the oldest supported app no longer uses it.

The studio checks and previews the new component as soon as the BFF and studio are rebuilt.

### Adding a module

1. Create `modules/<name>/` with `module.json`, `screens/`, `bff/` and `web/`, shaped like
   the weather module.
2. In `bff/index.ts`, export a `BffModule`: GraphQL types and resolvers, a data loader per
   screen, and per-request context.
3. In `web/index.ts`, export a `WebModule`: mutation documents and widgets.
4. Add it to `apps/bff/src/modules.ts`, `apps/web/src/modules.ts` and `apps/web/app/modules.css`.

Nothing else in the apps changes: the menu, routes, schema and screens come from the module.

### Adding a page

- **With data of its own:** `npm run page:new -- <name> --module <module>`. The generator in
  `tools/generators/` adds the route, a data loader with its state schema, a starting layout and a
  test, and registers the loader. Deploy the BFF; the apps get the route from its `pages` list.
- **With no data at all,** such as help or about: add `--static`. Only the route and a layout,
  served by the contract's `noData` loader.
- **With data a module already loads:** New page in the studio. The page's route is a `page` block
  in its layout, so it is versioned and published like a layout, with no deploy.

[pages.md](pages.md) has both, the checks the BFF makes, and how a studio page is served.

## Ready for federation

![Federation later](diagrams/federation-later.png)

- The BFF's schema is a Federation 2 subgraph (`buildSubgraphSchema`). `City` is an entity with
  `@key(fields: "id")`.
- Each module owns its own types. Query and Mutation are extended, never copied.
- Resolvers and screen data read weather through `WeatherSource`, so that source can later be a
  call through Apollo Router instead of the backend's client.
- The request context comes from the request, so a subgraph behind a router works the same.

Later, Hono stays at the edge and Apollo Router joins the subgraphs. Check Apollo's licence terms
for the Router features you need first.

## Limits of the POC

- In-memory weather cache and rate limit: several BFF copies would share them through Redis.
- A demo sign-in, not a real one: a person picks a persona (Everyday or Expert) and the BFF signs
  it into a token ([personas.md](personas.md)). There are no passwords and one tenant. The studio is
  protected only by a shared admin token, and listens on this computer only.
- One environment: each screen has one live version. Listing screens scans the table.
- wttr.in reports its observation time in UTC, and names its nearest weather station, which can
  be another town: the page names the city as typed, and the station in the small print.
- The website's chart labels are small on a phone; "Show as a table" gives the same numbers. The
  mobile app draws a narrower chart, so its labels stay readable.
- The mobile app's automated tests run in its browser version and as unit tests. On a real phone it has
  only been tried by hand, in Expo Go.
- Features are turned on or off in `feature.json`, which needs a rebuild and a restart. There is
  no feature flag service yet; [features.md](features.md#feature-flags) has the suggested shape and
  the open questions.
- Web vitals are only logged by the BFF. Nothing stores or charts them; production would send them
  to the approved monitoring tool.
- Screenshots exist for Windows and Linux only. A Mac makes its own the first time and fails that run.
- The Docker image holds the whole workspace (about 1 GB). A slimmer production image is possible.

## Diagrams

The `.mmd` files in `docs/diagrams` are Mermaid text, shown by GitHub and accepted by
Lucidchart's diagram-as-code feature. The PNG files are copies for quick viewing.
