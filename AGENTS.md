# AGENTS.md

Weather SDUI is a proof of concept for server-driven UI. A BFF merges a **stored screen layout**
(a json-render spec, versioned in a registry) with **live data**. Then the website (Next.js) and
the mobile app (Expo) draw the same screen JSON. A studio edits, previews, publishes and rolls
back layouts without a deploy. People read README.md; this file is for coding agents. Each app,
module and the contract package has its own AGENTS.md with local rules; the nearest one wins.

## Commands

Node.js 24 to 26. pnpm comes through npx; install nothing globally.

| Task | Command |
| --- | --- |
| Install and build once | `npm run setup` |
| Type checks, unit tests, boundary rules | `npm run check` |
| Only what changed | `npx nx affected -t typecheck test` |
| Boundary rules alone | `npm run lint` |
| Regenerate JSON Schemas after a prop, input or state change | `npm run schemas:update` |
| Rewrite the GraphQL snapshot after an intended, additive change | `npm run schema:update` |
| Regenerate the backend client after an OpenAPI change | `npm run clients:generate` |
| Add a page with its own data to a module | `npm run page:new -- <name> --module <module>` (docs/pages.md) |
| Add a page with no data (help, about) | `npm run page:new -- <name> --module <module> --static` |
| Add a page with data from a new backend endpoint | `npm run page:new -- <name> --module <module> --endpoint /v1/<name>` |
| Browser tests (build first: `npm run build`) | `npm run e2e`; set `PW_CHANNEL=msedge` or `chrome` |
| Run everything locally | `npm start` (ports 4300, 4400, 4200, 3200, 3300) or `npm run docker:up` |
| The same in Docker, picking up edits with no rebuild | `npm run docker:dev` (docs/docker.md) |
| Restore the vendor agent skills | `npx skills install` (reads `skills-lock.json`) |

Run one project's target with `npx nx run <project>:<target>`, such as
`npx nx run @weather-sdui/bff:test`.

## Map

```
apps/web/        Next.js website: routes and menu from the BFF's pages query, draws screens
apps/mobile/     Expo app: the same screens, drawn with React Native
apps/studio/     Next.js studio: edit, preview, publish, roll back layouts; ask Gemini
apps/bff/        Hono + Apollo Server (Federation 2 subgraph): builds screens, /graphql, /admin/graphql
apps/core-stub/  Weather backend stand-in: REST from contracts/openapi, wttr.in adapter
apps/flags/      Feature flag service, on its own: OFREP for the BFF's OpenFeature, its own page to switch flags
modules/weather/ One business area: GraphQL, screen data, features, layouts, web and mobile entries
packages/        Shared code with no business logic (contract, renderer core, registry, UI kits, tokens, clients)
contracts/       GraphQL snapshot, OpenAPI contract, generated screen JSON Schema
tools/generators/ Nx generator: a new page in a module (route, loader, layout, schema, test)
e2e/             Playwright tests against a fake wttr.in and a fake Gemini
docs/            Architecture; read docs/decision-trees.md before adding something
```

Adding a page or connecting an API: follow `docs/add-a-page-or-api.md`.
Where the project stands and what is left: `docs/continue-prompt.md`. Update it when that changes.

## Rules that always apply

- **Boundaries:**
  - apps may use packages and modules;
  - modules may use packages only;
  - packages may use packages only.
  - `scope:no-react` packages (contract, renderer core, tokens, registry) never import React or Next.js.
  - `npm run lint` enforces all of this. Never silence the rule; move the code instead.
- **The screen contract is the source of truth.**
  - Components and their props are Zod schemas in `packages/sdui-contract`.
  - JSON Schema files are generated from them: never edit `contracts/screen/screen.schema.json`, `modules/*/schemas/*.json` or `input.schema.json` by hand.
- **Old apps must keep working.**
  - A new component or prop raises `RENDERER_VERSION`.
  - A new prop is optional and records `propsSince`.
  - Changing what a prop means, or removing it, needs a new component.
  - A layout using something new gives it a `fallback` (at most 3 deep).
- **GraphQL changes are additive.** Add fields and arguments; never remove or rename them. The schema test compares with `contracts/graphql/bff.graphql`.
- **Clients talk to the BFF only.**
  - The website goes through `/api/graphql`, and mobile through the BFF's `/graphql`.
  - Neither calls the backend or wttr.in directly.
- **Every external version lives in the `catalog` of `pnpm-workspace.yaml`.** Use `catalog:` in package.json, never a version number.
- **Styles come from design tokens only:** `packages/design-tokens`.
- **Tests sit next to the code** as `*.test.ts(x)`. `docs/decision-trees.md` ("What tests does this change need?") says which tests a change needs.
- **Keep the docs current.** A change in behaviour updates the doc that describes it, in the same change.

## Never

- Read, print or copy secrets: `.env`, `*_key*`, or the file `GEMINI_API_KEY_FILE` points to.
- Edit a published screen version in the registry. Save a new version and publish it.
- Commit `dist/`, `.next/`, `.data/`, `coverage/`, test results, or the vendor skill folders listed in `.gitignore`.
- Call real wttr.in or Gemini from tests. Use the fakes in `e2e/`.
- Put employer, client or internal project names in this public repository.

## Definition of done

1. `npm run check` passes.
2. Generated files are up to date: `npm run schemas:update` and `npm run schema:update` leave no diff.
3. Anything a person sees passes `npm run e2e`, including axe and the page-weight budget (200 KB JS).
4. Docs and the right AGENTS.md are updated.
5. Commit messages are in plain English: a short summary line, then why.
