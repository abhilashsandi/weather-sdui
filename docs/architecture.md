# Architecture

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
