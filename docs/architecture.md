# Architecture

How the parts fit together. For what each technology does and how they connect, such as Hono
and Apollo Server, see [technologies.md](technologies.md). For the calls and the JSON at each
step, including how the layout is merged with live data, see [calls-and-merge.md](calls-and-merge.md).

## Layers

![Architecture](diagrams/architecture.png)

| Layer | Here |
| --- | --- |
| Experience | `apps/web`: Next.js. It renders each page on the server, then json-render takes over in the browser |
| Platform orchestration: BFF / API gateway | `apps/bff`: Hono does the gateway jobs (session cookie, rate limit, routing, health). Apollo Server answers GraphQL at `/graphql` |
| Domain logic | `modules/weather/src/bff`: GraphQL types and resolvers, and the screen's data |
| Integration abstraction | `modules/weather/src/bff/adapters/wttr`: calls wttr.in, checks the reply with Zod, maps it to the module's own types |

The browser only talks to the website. `apps/web/app/api/graphql/route.ts` passes its GraphQL
calls to the BFF, whose address is read at run time (`BFF_URL`).

## A screen: stored layout plus data

![Screen merge](diagrams/screen-merge.png)

1. **The layout is stored, without data.** `modules/weather/screens/weather.home.json` is a
   json-render spec: `root`, `elements` and starting `state`. Text that depends on the weather reads
   it from state, for example `{ "$state": "/weather/temperature" }`. Sections show or hide with
   json-render's `visible`, for example `{ "$state": "/status", "eq": "ok" }`.
2. **The BFF loads it through a screen store.** `createFileScreenStore` reads the module's
   `screens` folder on each request. A database store (S3 for each version, DynamoDB for the
   live one) can replace it behind the same `ScreenStore` interface.
3. **The module supplies the data.** `weatherHome` gets the weather and turns it into text ready to
   show ("62°F", "Sunny, feels like 54°F") plus a `status`.
4. **The BFF merges them.** It puts the data into the layout's `state` and checks the whole screen
   against the contract with Zod before sending it.
5. **json-render draws it,** filling in each `$state` and applying `visible`.

So the layout can change without a code change, and the data can change without touching the
layout.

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

## Data for hand-built screens

The hourly chart is not server-driven: a chart is a poor fit for screen JSON. It asks GraphQL for
exactly what it needs:

```graphql
query { weather(city: "Dallas", units: F) { ... on WeatherReport { hours { time temperature } } } }
```

`weather` returns a union, `WeatherReport | WeatherUnavailable`, so failures are typed.

## Modules

![Folders](diagrams/folders.png)

A module brings everything for its area, and the apps load it without knowing it:

| In `modules/weather` | Used by |
| --- | --- |
| `module.json`: id, routes, screen per route, widgets | Both apps: the menu, the routes |
| `screens/*.json`: stored layouts | The BFF's screen store |
| `src/bff`: GraphQL types, resolvers, screen data, adapter | The BFF |
| `src/web`: mutation documents, hand-built widgets | The website |

Each app names its modules in one place: `apps/bff/src/modules.ts`, and
`apps/web/src/modules.ts` with `apps/web/app/modules.css`.

## Folder structure

The workspace has three kinds of folders. **apps** are what runs and is deployed. **packages**
are shared code with no business logic. **modules** are business areas that plug into the apps.

```
weather-sdui/
├─ apps/
│  ├─ bff/                     The BFF: Hono + Apollo Server, port 4200
│  └─ web/                     The website: Next.js, port 3200
├─ packages/
│  ├─ design-tokens/           Token names and their CSS values
│  ├─ sdui-contract/           What a screen may contain, and its checks
│  ├─ sdui-renderer-core/      Checks a screen before drawing it, runs its actions (no UI)
│  └─ ui-web/                  React components, json-render registry, screen renderer
├─ modules/
│  └─ weather/                 The weather area: adapter, GraphQL, stored screen, widget
├─ e2e/                        Browser tests against a fake wttr.in
├─ docs/                       This document and its diagrams
├─ Dockerfile, docker-compose.yml
├─ nx.json                     Nx: build order, caching
├─ pnpm-workspace.yaml         The workspace's folders, and every external version
└─ tsconfig.base.json          TypeScript settings shared by all
```

Each package and module has its own `package.json`, a `tsconfig.json` for type checking and a
`tsconfig.build.json` that compiles `src` into `dist`. Nx reads the dependencies between them,
so `nx run-many -t build` builds the contract before the code that uses it.

### apps/bff: the BFF host

| File | What it does |
| --- | --- |
| `src/server.ts` | Starts the server on port 4200, and stops it cleanly on Ctrl+C or a container stop |
| `src/app.ts` | The Hono app: request id, session cookie, rate limit, `/health`, and `/graphql` handed to Apollo Server through its integration API. Builds each request's context |
| `src/schema.ts` | The host's part of the GraphQL schema (`Screen`, `ActionReply`, `screen(id)`, the `JSON` scalar), joined with every module's part into one Federation 2 subgraph |
| `src/screens.ts` | Builds a screen: finds the module that owns it, loads the stored layout, merges in the module's data, checks the result |
| `src/screen-store.ts` | Where stored layouts come from. Today: JSON files. Later: the screen registry |
| `src/limits.ts` | Refuses GraphQL queries nested more than 8 levels |
| `src/modules.ts` | The list of modules this BFF serves: the only place a module is named |
| `src/*.test.ts` | Tests that call the app in memory, with a fake weather service |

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

### packages: shared, no business logic

| Package | File | What it does |
| --- | --- | --- |
| `design-tokens` | `src/index.ts` | The token names a screen may use: spaces, tones, emphasis |
| | `src/tokens.css` | Their values for the web, as CSS variables |
| `sdui-contract` | `src/catalog.ts` | The props of each component, and the json-render catalog made with `defineCatalog` |
| | `src/actions.ts` | The actions (`navigate`, `toast`, `callMutation`) and their params |
| | `src/state.ts` | `$state`, `$bindState` and `visible`, limited to safe forms |
| | `src/screen.ts` | The screen format, the stored layout format (`ScreenTemplate`), and the checks |
| | `src/graph.ts` | Checks that the elements form a tree, so nothing loops |
| | `src/modules.ts` | What a module provides: `module.json`'s shape and the BFF module interface |
| `sdui-renderer-core` | `src/sanitize.ts` | Before drawing, leaves out what this app cannot draw and stops loops |
| | `src/actions.ts` | json-render's action handlers: check params, then call the app |
| `ui-web` | `src/registry.tsx` | The React component for each catalog type, registered with `defineRegistry` |
| | `src/ScreenRenderer.tsx` | Draws a screen with json-render's `JSONUIProvider` and `Renderer` |
| | `src/modules.ts` | What a module provides to the website: mutations and widgets |
| | `src/styles.css` | The components' styles, from token variables only |

### modules/weather: one business area

```
modules/weather/
├─ module.json                 id, routes, screen per route, widgets
├─ screens/
│  └─ weather.home.json        The stored layout: a json-render spec without data
└─ src/
   ├─ bff/                     Used by the BFF
   │  ├─ adapters/wttr/
   │  │  ├─ client.ts          Calls wttr.in, with a timeout and one retry
   │  │  ├─ schema.ts          Zod check of wttr.in's reply
   │  │  ├─ map.ts             Turns it into this module's own types
   │  │  └─ fixtures/dallas.json  A real reply, for tests
   │  ├─ source.ts             WeatherSource: the adapter behind a 10-minute cache
   │  ├─ input.ts              Checks a city name and the units
   │  ├─ screen-data.ts        The data for weather.home, as text ready to show
   │  ├─ schema.ts             The module's GraphQL types, Query and Mutation fields
   │  ├─ resolvers.ts          Answers them
   │  └─ index.ts              The BFF module: everything above, for apps/bff
   └─ web/                     Used by the website
      ├─ mutations.ts          The GraphQL documents the screen's buttons may run
      ├─ HourlyChart.tsx       A hand-built widget that asks GraphQL for its own data
      ├─ web.css               Its styles
      └─ index.ts              The web module: everything above, for apps/web
```

**Why `screens/` is outside `src/`.** `src` holds code that TypeScript compiles into `dist`.
`screens` holds data: JSON that the BFF reads from disk on every request, so an edit shows on
the next load without a rebuild, and that will move into the screen registry later. Keeping it
apart means one copy, and no build step for content. `module.json` sits at the root for the same
reason.

**A difference from the planned structure.** The planned layout puts `bff/` and `web/` at the
module's root, next to `screens/`. Here they are under `src/` only because the TypeScript build
compiles one source folder. Moving them up means changing the module's `tsconfig.build.json` and
the paths in its `package.json` exports.

### Dependency rules

| From | May use | Must not use |
| --- | --- | --- |
| `apps/*` | `packages/*`, `modules/*` | Another app |
| `modules/*` | `packages/*` | Another module |
| `packages/*` | Other packages | `apps/*`, `modules/*` |
| `sdui-contract`, `sdui-renderer-core`, `design-tokens` | Each other, json-render, Zod | React components or the DOM, so a mobile app can share them |
| The website and widgets | GraphQL through `/api/graphql` | The adapter or wttr.in directly |

These are conventions in this POC. Nx's module boundary rules can enforce them later.

### Adding a module

1. Create `modules/<name>/` with `module.json`, `screens/`, `src/bff` and `src/web`, shaped like
   the weather module.
2. In `src/bff/index.ts`, export a `BffModule`: GraphQL types and resolvers, a data loader per
   screen, and per-request context.
3. In `src/web/index.ts`, export a `WebModule`: mutation documents and widgets.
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
- No sign-in: every visitor gets an anonymous session.
- wttr.in reports its observation time in UTC, and names its nearest weather station, which can
  be another town: the page names the city as typed, and the station in the small print.
- The chart's labels are small on a phone; "Show as a table" gives the same numbers.
- The Docker image holds the whole workspace (about 1 GB). A slimmer production image is possible.

## Diagrams

The `.mmd` files in `docs/diagrams` are Mermaid text, shown by GitHub and accepted by
Lucidchart's diagram-as-code feature. The PNG files are copies for quick viewing.
