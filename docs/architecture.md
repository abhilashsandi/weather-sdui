# Architecture

How the parts fit together. For what each technology does and how they connect, such as Hono
and Apollo Server, see [technologies.md](technologies.md). For the calls and the JSON at each
step, including how the layout is merged with live data, see [calls-and-merge.md](calls-and-merge.md).
For where layouts are stored and how the studio edits them, see
[registry-and-studio.md](registry-and-studio.md).

## Layers

![Architecture](diagrams/architecture.png)

| Layer | Here |
| --- | --- |
| Experience | `apps/web`: Next.js. It renders each page on the server, then json-render takes over in the browser. `apps/studio`: edits the stored layouts |
| Platform orchestration: BFF / API gateway | `apps/bff`: Hono does the gateway jobs (session cookie, rate limit, routing, health, the admin token). Apollo Server answers GraphQL at `/graphql`, and a second one the studio's admin API at `/admin/graphql` |
| Screen registry | `packages/screen-registry`: layout versions in DynamoDB |
| AI | `apps/bff/src/assistant`: Gemini proposes layout changes for the studio; the BFF checks them |
| Domain logic | `modules/weather/bff`: GraphQL types and resolvers, and the screen's data |
| Integration abstraction | `modules/weather/bff/adapters/wttr`: calls wttr.in, checks the reply with Zod, maps it to the module's own types |

The browser only talks to the website. `apps/web/app/api/graphql/route.ts` passes its GraphQL
calls to the BFF, whose address is read at run time (`BFF_URL`).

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
checks every screen again before drawing it (`sanitizeSpec`): it leaves out unknown components,
invalid props and invalid actions, and stops loops.

## Opening a page

![Page load](diagrams/page-load.png)

## Pressing a button

![Button click](diagrams/button-click.png)

`callMutation` names a GraphQL mutation that a module registered, with its variables. The reply is
an `ActionReply`: a new screen, a message, or both. Expected failures (an unknown city, the
service down) come back as a screen with a notice, not as GraphQL errors.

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
| `module.json`: id, routes, screen per route, hand-built widgets if any | Both apps: the menu, the routes |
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
│  ├─ studio/                  The screen studio: Next.js, port 3300
│  └─ web/                     The website: Next.js, port 3200
├─ packages/
│  ├─ design-tokens/           Token names and their CSS values
│  ├─ sdui-contract/           What a screen may contain, and its checks
│  ├─ sdui-renderer-core/      Checks a screen before drawing it, runs its actions (no UI)
│  ├─ screen-registry/         Layout versions, live pointer, change log: DynamoDB, file or memory
│  └─ ui-web/                  React components, json-render registry, screen renderer
├─ modules/
│  └─ weather/                 The weather area: adapter, GraphQL, starting layout
├─ contracts/graphql/bff.graphql  The public GraphQL schema; tests fail on a breaking change to it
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
`tsconfig.build.json` that compiles `src` into `dist`. Nx reads the dependencies between them,
so `nx run-many -t build` builds the contract before the code that uses it.

### apps/bff: the BFF host

```
apps/bff/src/
├─ server.ts            Opens the screen registry, loads the starting layouts, starts on port 4200
├─ app.ts               Puts the app together: middleware, /health, /graphql, /admin/graphql
├─ modules.ts           The modules this BFF serves: the only place a module is named
├─ http/                Hono middleware, one job per file
│  ├─ env.ts            What the middleware puts on each request
│  ├─ session.ts        The anonymous session cookie
│  ├─ rate-limit.ts     Requests per minute for one session
│  ├─ admin-auth.ts     The admin token check for /admin/*
│  └─ graphql.ts        Hands a request to an Apollo Server and replies through Hono
├─ graphql/             The app's GraphQL
│  ├─ schema.ts         The host's part (Screen, ActionReply, screen(id), JSON), joined with the modules' parts into one Federation 2 subgraph
│  ├─ context.ts        Each request's context: request id, session, logger, module contexts, screen()
│  ├─ limits.ts         Refuses queries nested more than 8 levels
│  └─ schema.test.ts    Fails on a breaking change against contracts/graphql/bff.graphql
├─ screens/             Building screens
│  ├─ builder.ts        Finds the owning module, takes the picked version, merges in its data, checks the result; the studio's preview uses the same merge
│  ├─ store.ts          Picks the version for the app's renderer, through a short cache cleared on publish and retire
│  ├─ registry.ts       Picks the storage: DynamoDB, a local file, or memory
│  └─ files.test.ts     Checks every module screen file against the contract and the supported renderers
├─ admin/               The studio's admin API at /admin/graphql
│  ├─ schema.ts         Its types and operations
│  ├─ resolvers.ts      Screens, versions, change log, preview, save draft, publish, propose change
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
| `app/page.tsx` | The start page: lists the pages the modules offer |
| `app/[...path]/page.tsx` | Every module page. Finds the route in the modules' `module.json`, asks the BFF for its screen, renders it on the server |
| `app/api/graphql/route.ts` | Passes the browser's GraphQL calls to the BFF, whose address is read at run time |
| `app/error.tsx`, `app/not-found.tsx` | What shows when the BFF does not answer, or the page does not exist |
| `app/globals.css`, `app/modules.css` | Page styles, and each module's styles |
| `src/module-page.tsx` | Draws the screen, runs its actions (navigate, toast, GraphQL mutations), shows the module's widgets |
| `src/bff.ts` | Asks the BFF for a screen, on the server |
| `src/header.tsx` | The menu, from the modules' routes |
| `src/modules.ts` | The list of modules this site shows: the only place a module is named |
| `next.config.ts` | Next.js settings for the workspace |

### apps/studio: the screen studio

```
apps/studio/
├─ app/
│  ├─ page.tsx                 The list of screens, from the admin API
│  ├─ screens/[id]/page.tsx    One screen's page, loaded on the server
│  └─ api/admin/route.ts       Passes the editor's calls to /admin/graphql, adding the admin token, which the browser never sees
└─ src/
   ├─ admin.ts                 The admin API calls and documents, from the server and from the browser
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
| `sdui-contract` | `src/components/*.ts` | One file per component: its Zod props, description, and whether it holds children |
| | `src/catalog.ts` | The json-render catalog, made with `defineCatalog` from those files |
| | `src/actions.ts` | The actions (`navigate`, `toast`, `callMutation`) and their params |
| | `src/state.ts` | `$state`, `$bindState` and `visible`, limited to safe forms |
| | `src/screen.ts` | The screen format, the stored layout format (`ScreenTemplate`), and the checks |
| | `src/graph.ts` | Checks that the elements form a tree, so nothing loops |
| | `src/renderer.ts` | The renderer version (semver), the supported versions, and `minRendererFor`: the oldest renderer that draws a spec |
| | `src/modules.ts` | What a module provides: `module.json`'s shape and the BFF module interface |
| `sdui-renderer-core` | `src/sanitize.ts` | Before drawing, leaves out what this app cannot draw and stops loops |
| | `src/actions.ts` | json-render's action handlers: check params, then call the app |
| `ui-web` | `src/components/*.tsx` | One React component per catalog type, typed from the catalog, including `HourlyChart` |
| | `src/registry.tsx` | Registers them with `defineRegistry`, which fails the build if one is missing |
| | `src/ScreenRenderer.tsx` | Draws a screen with json-render's `JSONUIProvider` and `Renderer` |
| | `src/modules.ts` | What a module provides to the website: mutations and widgets |
| | `src/styles.css` | The components' styles, from token variables only |
| `screen-registry` | `src/types.ts` | The `ScreenRegistry` interface: live, versions, save, publish, audit, seed |
| | `src/dynamo.ts` | The registry in DynamoDB: one table, a partition per screen |
| | `src/file.ts` | The same in one local JSON file, for running without a database |
| | `src/memory.ts` | The same in memory, for tests; the file version builds on it |
| | `src/seed.ts`, `src/cache.ts` | Screen files into the registry (new screens live, changed files as drafts); the short caches |

### modules/weather: one business area

```
modules/weather/
├─ module.json                 id, routes, screen per route, widgets
├─ screens/
│  └─ weather.home.json        The screen's layout as a file: new screens go live, changes become drafts
├─ bff/                        Used by the BFF
│  ├─ adapters/wttr/
│  │  ├─ client.ts             Calls wttr.in, with a timeout and one retry
│  │  ├─ schema.ts             Zod check of wttr.in's reply
│  │  ├─ map.ts                Turns it into this module's own types
│  │  └─ fixtures/dallas.json  A real reply, for tests
│  ├─ source.ts                WeatherSource: the adapter behind a 10-minute cache
│  ├─ input.ts                 Checks a city name and the units
│  ├─ screen-data.ts           The data for weather.home, as text ready to show
│  ├─ schema.ts                The module's GraphQL types, Query and Mutation fields
│  ├─ resolvers.ts             Answers them
│  └─ index.ts                 The BFF module: everything above, for apps/bff
└─ web/                        Used by the website
   ├─ mutations.ts             The GraphQL documents the screen's buttons may run
   ├─ web.css                  Styles for hand-built parts (none now)
   └─ index.ts                 The web module: everything above, for apps/web
```

Each part of a module sits at its root, side by side: `screens/` (data), `bff/` (code the BFF
loads), `web/` (code the website loads), and `module.json`. A module could add `mobile/` and
`agent-tools/` the same way. The build compiles `bff/` and `web/` into `dist/bff/` and `dist/web/`;
`screens/` and `module.json` are data and are read as they are, with no build step.

### Dependency rules

| From | May use | Must not use |
| --- | --- | --- |
| `apps/*` | `packages/*`, `modules/*` | Another app |
| `modules/*` | `packages/*` | Another module |
| `packages/*` | Other packages | `apps/*`, `modules/*` |
| `sdui-contract`, `sdui-renderer-core`, `design-tokens` | Each other, json-render, Zod | React components or the DOM, so a mobile app can share them |
| The website and widgets | GraphQL through `/api/graphql` | The adapter or wttr.in directly |

`npm run lint` enforces them with Nx's module-boundary rule (`eslint.config.mjs`): each
project's `package.json` carries tags (`type:app`, `type:module`, `type:package`, and
`scope:no-react` for the contract, renderer core, tokens and registry), and lint fails on an import
that breaks the table. An import of a package a project does not declare fails earlier: pnpm does
not resolve it. `.github/CODEOWNERS` names who reviews each folder.

### Adding a component

1. `packages/sdui-contract/src/components/<name>.ts`: its Zod props, description, and `since`,
   the renderer version that first draws it; then add it to `components/index.ts`. Raise
   `RENDERER_VERSION` in `src/renderer.ts` and add it to `SUPPORTED_RENDERERS`.
2. `packages/ui-web/src/components/<Name>.tsx`: its React component, then add it to
   `components/index.ts`. TypeScript fails until both sides have it.
3. Its styles in `packages/ui-web/src/styles.css`, from token variables only.

The studio checks and previews the new component as soon as the BFF and studio are rebuilt.

### Adding a module

1. Create `modules/<name>/` with `module.json`, `screens/`, `bff/` and `web/`, shaped like
   the weather module.
2. In `bff/index.ts`, export a `BffModule`: GraphQL types and resolvers, a data loader per
   screen, and per-request context.
3. In `web/index.ts`, export a `WebModule`: mutation documents and widgets.
4. Add it to `apps/bff/src/modules.ts`, `apps/web/src/modules.ts` and `apps/web/app/modules.css`.

Nothing else in the apps changes: the menu, routes, schema and screens come from the module.

## Ready for federation

![Federation later](diagrams/federation-later.png)

- The BFF's schema is a Federation 2 subgraph (`buildSubgraphSchema`). `City` is an entity with
  `@key(fields: "id")`.
- Each module owns its own types. Query and Mutation are extended, never copied.
- Resolvers and screen data read weather through `WeatherSource`, so that source can later be a
  call through Apollo Router instead of the adapter.
- The request context comes from the request, so a subgraph behind a router works the same.

Later, Hono stays at the edge and Apollo Router joins the subgraphs. Check Apollo's licence terms
for the Router features you need first.

## Limits of the POC

- In-memory weather cache and rate limit: several BFF copies would share them through Redis.
- No sign-in: every visitor gets an anonymous session. The studio is protected only by a shared
  admin token, and listens on this computer only.
- One environment: each screen has one live version. Listing screens scans the table.
- wttr.in reports its observation time in UTC, and names its nearest weather station, which can
  be another town: the page names the city as typed, and the station in the small print.
- The chart's labels are small on a phone; "Show as a table" gives the same numbers.
- The Docker image holds the whole workspace (about 1 GB). A slimmer production image is possible.

## Diagrams

The `.mmd` files in `docs/diagrams` are Mermaid text, shown by GitHub and accepted by
Lucidchart's diagram-as-code feature. The PNG files are copies for quick viewing.
