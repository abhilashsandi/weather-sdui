# Technologies and how they work together

What each technology in this project does, why it is here, and how it connects to the others.
For the layers and the folders, see [architecture.md](architecture.md). For the calls and the JSON
at each step, see [calls-and-merge.md](calls-and-merge.md).

## The whole picture

```
Browser                                   Phone
  │  HTML, then clicks                       │
  ▼                                          ▼
Next.js (React)                           Expo app (React Native)
  json-render + React components            json-render + React Native components
  │  GraphQL over HTTP                       │  GraphQL over HTTP, directly
  ▼                                          │
Hono ◀───────────────────────────────────────┘  ── session, rate limit, routing, /health
  │  hands /graphql over
  ▼
Apollo Server  ── runs GraphQL; schema built as a Federation subgraph
  │  calls resolvers and screen data          live layout ──▶ screen registry (DynamoDB)
  ▼                                                                   ▲
Weather module  ── cache; generated client                           │ save, publish
  │  REST (OpenAPI)                          Studio (Next.js) ──▶ /admin/graphql
  ▼
Weather backend (core-stub)  ── partner adapter, Zod checks
  │  HTTP
  ▼
wttr.in
```

Zod runs through every layer. Nx and pnpm build and wire the parts. Docker runs them.

## The technologies

### TypeScript

JavaScript with types. Every part of the project is written in it, so a mistake such as a
missing prop or a wrong field name shows while building, not in front of a user.

### Next.js and React

**React** builds web pages from components. **Next.js** is a framework around React that
renders pages on the server, handles routes and serves the site.

Here:

- `app/[...path]/page.tsx` is a **server component**. It runs only on the server, asks the BFF
  for the screen, and sends finished HTML, so the page shows before any JavaScript runs.
- `src/module-page.tsx` is a **client component** (`'use client'`). It is rendered to HTML on the
  server too, then runs in the browser, where it handles clicks.
- `app/api/graphql/route.ts` is a **route handler**: a small server endpoint inside Next.js that
  passes the browser's GraphQL calls on to the BFF.

### json-render (Vercel)

A library that turns JSON into React components. Its JSON is a **spec**: `root`, a flat list of
`elements` (each with `type`, `props`, `children`, `on`), and `state`.

It has three parts, all used here:

| Part | What it is | Here |
| --- | --- | --- |
| Catalog | The components and actions a spec may use, with Zod schemas | `defineCatalog` in `packages/sdui-contract/src/catalog.ts`, one file per component in `src/components/` |
| Registry | The React component for each catalog type | `defineRegistry` in `packages/ui-web/src/registry.tsx`, one file per component in `src/components/` |
| Renderer | Walks the spec and draws it | `JSONUIProvider` and `Renderer` in `packages/ui-web/src/ScreenRenderer.tsx` |

While drawing, json-render:

- fills in `{ "$state": "/weather/temperature" }` from the spec's `state`;
- shows or hides elements by their `visible` condition;
- keeps typed text in state through `{ "$bindState": "/form/city" }`;
- runs an element's `on.press` action when a component calls `emit('press')`.

### React Native and Expo

**React Native** builds phone apps from React components, but the components are native views
(`View`, `Text`, `TextInput`, `Pressable`) instead of HTML. **Expo** is the toolkit around it: it
starts the app on a phone, emulator or browser, and **Metro** is its bundler.

Here:

- `apps/mobile` is an Expo app. It asks the BFF for the same screen as the website and draws it.
- `packages/ui-native` holds the same components as `ui-web`, written with React Native views.
  The chart uses **react-native-svg**, which draws SVG on iOS, Android and the web.
- **react-native-web** turns React Native views into HTML. It lets the mobile app run in a
  browser (Expo's **w**), and lets the unit tests draw the native components in jsdom.
- json-render has a React Native renderer, `@json-render/react-native`, with the same catalog,
  registry and renderer API as `@json-render/react`. One difference: a native component calls
  `emit('press')` from its context, where a web one calls `on('press').emit()`.
- React Native needs one exact React version (19.3.0 for Expo SDK 58), so the mobile app and
  `ui-native` take their versions from a `mobile` catalog in `pnpm-workspace.yaml`. Shared
  packages accept any React 19.3.

### GraphQL

A query language for APIs. The server publishes a **schema** of types, and each client asks for
exactly the fields it wants. Reading uses a **query**, changing uses a **mutation**.

Here it carries two kinds of data:

- **Whole screens:** `screen(id, ctx, params)` returns a json-render spec as one `JSON` value, the version picked for the app's renderer.
  GraphQL types the screen's metadata; Zod checks the spec.
- **Typed data:** `weather(city, units)` returns fields that hand-built screens and agents pick from. Its result is
  a union, `WeatherReport | WeatherUnavailable`, so a failure is a typed answer, not an error.

### Apollo Server

A GraphQL server: it reads a query, checks it against the schema, calls the **resolvers** (the
functions that fetch each field), and builds the reply. It knows nothing about HTTP routing,
cookies or health checks.

### Apollo Federation (subgraph)

Federation splits one big GraphQL API into **subgraphs** that different teams own, and **Apollo
Router** joins them back into one graph for clients. An **entity** such as
`City @key(fields: "id")` is a type other subgraphs can refer to by its key.

Here the schema is already a Federation 2 subgraph (`buildSubgraphSchema` from
`@apollo/subgraph`). It runs alone today; no router is needed until there is a second subgraph.

### Hono

A small, fast web framework built on the web's standard `Request` and `Response`. It handles HTTP:
routes, middleware, cookies. It runs on Node.js, Bun, Deno or Cloudflare Workers.

Here it does the gateway jobs from the architecture: a request id, the session cookie, the rate
limit, `/health`, and routing `/graphql` to Apollo Server. On Node.js it runs through
`@hono/node-server`.

### Zod

A library that describes the shape of data and checks real data against it. One Zod schema
gives a TypeScript type, a check that never throws (`safeParse`), and readable error messages.

| Where | What it checks |
| --- | --- |
| The wttr.in adapter | The reply has the fields we use. It turns wttr.in's numbers-as-text into numbers |
| The contract | Each component's props and each action's params; the screen format. `z.toJSONSchema` turns the same rules into `contracts/screen/screen.schema.json`, so a tool or client in another language can check a layout or generate types from it |
| json-render's catalog | The same Zod schemas, passed to `defineCatalog` |
| The BFF | Every screen, before it is sent |
| The website | Every screen and action again, before drawing or running |
| Inputs | City names and units |

### pino

A fast logger that writes JSON lines. The BFF tags each line with the request id, so one
request's lines can be found together.

### wttr.in

A free weather service. `https://wttr.in/Dallas?format=j1` returns the current weather, three days
of forecast and three-hourly readings as JSON. It is the "external adapter" of this POC.

### Nx and pnpm

**pnpm** installs packages and links the workspace's own packages together, so `apps/bff` can
import `@weather-sdui/weather` like any package. `pnpm-workspace.yaml` lists the folders and
fixes every external version in one place.

**Nx** runs tasks across the workspace in the right order and caches results.
`nx run-many -t build` sees that the BFF uses the weather module, which uses the contract, and
builds them in that order, skipping anything unchanged. `nx affected` runs only what a change
touches, as CI does. Nx's module-boundary rule, run through **ESLint** (`npm run lint`), fails on
an import that breaks the dependency rules between apps, modules and packages.

### GitHub Actions

`.github/workflows/ci.yml` runs on every pull request: typecheck and unit tests for what changed
(including the GraphQL schema check and every screen file against the supported renderers), the
boundary rules, a full build, and the browser tests with Playwright's own Chromium. It keeps the
screenshots from each run, and Playwright traces when a test fails.

### Vitest and Playwright

**Vitest** runs the unit tests: the contract, the renderer, the backend and its adapter, the BFF. **Playwright**
drives a real browser through the website, the studio and the mobile app's browser version (`e2e/`),
against a fake wttr.in and a fake Gemini. It also takes screenshots of each screen and weighs the page.
**axe** (`@axe-core/playwright`) checks each page against WCAG 2.2 AA inside those tests.

### OpenAPI, openapi-typescript and openapi-fetch

The BFF calls the weather backend over REST. Its API is written once, as OpenAPI, in
`contracts/openapi/weather-core.yaml`. **openapi-typescript** turns it into TypeScript types
(`packages/api-clients/src/generated`), and **openapi-fetch** is a small typed `fetch` on top: a
wrong path, query parameter or field fails to compile. The backend stand-in types its answers from
the same file, and its tests check every answer against the contract's schemas with **Ajv**.

### DynamoDB

The screen registry's database: a key-value and document store from AWS. Each saved layout is one
item holding the layout as a JSON document. Transactions with conditions make a save fail when
someone saved first. Locally it runs as DynamoDB Local in Docker; the BFF uses the AWS SDK
(`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`), so pointing it at AWS needs only settings.
See [registry-and-studio.md](registry-and-studio.md).

### CodeMirror

The text editor in the studio, with JSON highlighting, folding, and broken JSON underlined as you
type (`codemirror`, `@codemirror/lang-json`, `@codemirror/lint`). The `diff` package compares two
versions line by line.

### Gemini

Google's model, used by the studio to turn a request in words into a layout change. The BFF calls
its REST API (`generateContent`) directly, without an SDK, with **structured output**: the request
carries a JSON Schema made from a Zod schema (`z.toJSONSchema`), and Gemini's answer must match
it. The answer is a list of **JSON Patch** operations, which the BFF applies and checks with the
same Zod contract as everything else. See [registry-and-studio.md](registry-and-studio.md#ask-gemini).

### Docker

Packs the built workspace into one image. `docker-compose.yml` runs it three times, as the BFF,
the website and the studio, next to DynamoDB Local, on a private network where the website and
the studio reach the BFF as `http://bff:4200`.

## How they work together

### Hono and Apollo Server

Hono receives every request. Apollo Server only ever sees GraphQL.

```
Request ─▶ Hono
            ├─ request id middleware      adds X-Request-Id
            ├─ session middleware         reads or sets the "sid" cookie, and the signed-in token (cookie or bearer)
            ├─ POST /auth/sign-in         the demo sign-in: a persona in, a signed token out
            ├─ GET /health                answered by Hono alone
            └─ /graphql
                 ├─ rate-limit middleware  per session, 429 when over
                 └─ handler ─▶ Apollo Server ─▶ resolvers
```

There is no ready-made Hono adapter for Apollo Server, so `apps/bff/src/http/graphql.ts` uses Apollo's
documented integration API, in about 30 lines:

1. **Request in.** Hono's request becomes Apollo's `HTTPGraphQLRequest`: method, headers (as
   Apollo's `HeaderMap`), query string and the parsed JSON body.
2. **Run.** `apollo.executeHTTPGraphQLRequest()` runs it. Its `context` function builds the
   request's context from what Hono already worked out: request id, session, a logger, each
   module's data access, and the screen builder.
3. **Response out.** Apollo's status, headers and body become a standard `Response` for Hono.

So each does one job. Anything HTTP stays in Hono, and every resolver gets a ready context.

### Apollo Server and the modules

At start-up the BFF builds one schema from several parts with `buildSubgraphSchema`:

- the host's own types: `Screen`, `ActionReply`, `screen(id)`, the `JSON` scalar;
- each module's types and resolvers, which extend `Query` and `Mutation`.

The host imports modules from `apps/bff/src/modules.ts` and never names their types or
resolvers. A new module adds its fields to the same graph.

### Zod and json-render

json-render's catalog is made of Zod schemas. `defineCatalog` takes our `componentProps` and
`ACTION_PARAMS`, so the same definitions:

- check screens in the BFF;
- check screens again in the browser;
- type each component in the registry (`defineRegistry` reads the catalog);
- describe the catalog to an AI model through `catalog.prompt()`, if wanted later.

### json-render and React

`ScreenRenderer` wraps json-render's `Renderer` in a `JSONUIProvider` that holds three things:

- **the registry:** our React components, by type;
- **a state store:** made from the spec's `state`, read by `$state` and written by `$bindState`;
- **the action handlers:** one function per action name, from `sdui-renderer-core`.

When a button is pressed, the component calls `emit('press')`. json-render finds `on.press`,
fills in `$state` values, and calls the handler. The handler checks the params with Zod, then
calls the website: `runMutation` for `callMutation`, the router for `navigate`.

A reply's new values are written to the same state store, so React changes only what differs:
see [rendering.md](rendering.md).

### Next.js and the BFF

Next.js talks to the BFF in two ways:

| When | Who calls | How |
| --- | --- | --- |
| Opening a page | The Next.js server | `fetch` to `BFF_URL/graphql`, inside the server component |
| Pressing a button | The browser | `fetch('/api/graphql')`, which the route handler passes on to `BFF_URL/graphql` |

The browser never needs the BFF's address, and needs no CORS, because it only talks to the
website. The mobile app is different: it has no server of its own, so it calls the BFF directly.
A native app needs no CORS either, but its browser preview does, so the BFF allows the origins
in `CORS_ORIGINS` (Hono's `cors` middleware, on `/graphql` only). The route handler reads `BFF_URL` at run time, so one build works locally and in Docker.

### Apollo Federation later

When a second team owns a domain, Apollo Router goes between Hono and the subgraphs:

```
Browser ─▶ Next.js ─▶ Hono (edge) ─▶ Apollo Router ─▶ experience subgraph (screens)
                                                   ├─▶ weather subgraph
                                                   └─▶ other subgraphs
```

Hono keeps the gateway jobs. Each subgraph is still an Apollo Server, hosted the same way.

### Nx, pnpm and TypeScript

- pnpm links the workspace packages through `workspace:*`.
- TypeScript compiles each package's `src` into `dist`.
- Nx runs those builds in dependency order: tokens, then contract, then renderer core and
  components, then the module, then the apps.

## One request, end to end

Pressing **Show weather** with "Austin" typed:

1. **React** button → `emit('press')` → **json-render** reads `on.press`, puts `"Austin"` in place
   of `{ "$state": "/form/city" }`.
2. **sdui-renderer-core** checks the params with **Zod** and calls `runMutation('changeCity', …)`.
3. The browser posts the `ChangeCity` mutation to `/api/graphql`. The **Next.js** route handler
   passes it on to the BFF.
4. **Hono** adds a request id, reads the session cookie, checks the rate limit, and hands
   `/graphql` to **Apollo Server**.
5. Apollo Server checks the mutation against the schema and the depth limit, and calls the weather
   module's `changeCity` resolver.
6. The resolver asks the BFF to build `weather.home`. The **screen store** loads the stored layout,
   and the module's screen data asks the **weather source**.
7. The source answers from its cache, or calls the **weather backend** through the client
   generated from its **OpenAPI** contract; the backend's adapter calls **wttr.in** and checks the
   reply with **Zod**.
8. The BFF merges the weather into the layout's `state`, checks the screen with **Zod**, and
   Apollo Server replies `{ screen }`.
9. The website shows the new screen through **json-render** and
   updates the address. The hourly chart is part of that screen, so nothing else is asked.
