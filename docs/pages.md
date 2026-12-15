# Adding a page: in code, or in the studio

For the steps to follow, with code to copy, see [add-a-page-or-api.md](add-a-page-or-api.md). This is the
reference: what each way writes, and what the BFF checks.

A page is three things: a **route** (its address and menu title), a **data loader** in the BFF,
and a **layout** in the screen registry. There are two ways to add one, depending on whether the
page needs data the BFF does not load yet.

| The page needs | Use | Ships with |
| --- | --- | --- |
| New data, a new backend call or new rules | The **page generator**: `npm run page:new` | A release of the BFF; the apps get the route from the BFF |
| No data at all, such as help or about | The page generator with **`--static`** | A release of the BFF, once; after that the studio changes its content |
| Data a module already loads, shown differently | **New page in the studio** | Nothing: it reaches the apps when it is published |
| The same page, laid out differently for one persona | A **layout variant** ([personas.md](personas.md)) | Nothing |
| A new kind of part on screen | A new component ([architecture.md](architecture.md#adding-a-component)) | New app releases |

Both ways give the same kind of page: the apps ask the BFF for its screen by id, and the BFF fills
its layout with data from a loader. The difference is only where the route comes from: a module's
`module.json`, or the `page` block of a layout published in the studio.

## In code: the page generator

```powershell
npm run page:new -- alerts --module weather --title "Weather alerts"
```

This is an Nx generator in `tools/generators/` (`npx nx g @weather-sdui/generators:page` is the
same thing). Run `npm run page:new` alone and it asks, in order: **which module**
(a pick-list of the folders under `modules/` that have a `module.json`; with only one, it uses
that one), **the page's name**, **where its data comes from** (a pick-list of the choices that
module supports, below), and for a new endpoint **its path**. Anything given on the command line
is not asked. Without a terminal, such as in CI, a missing module or name is an error that says
what to pass. The prompts use `@clack/prompts`, the library Nx itself uses, loaded through Nx.

The first time Nx runs on a computer, it may ask whether to share usage data with the Nx team,
and saves the answer as `"analytics"` in `nx.json`. Don't commit that change unless the team has
agreed on the setting. Add `--requires weather.station` for a page only some personas may open, `--path`
for another address, and `--dry-run` to see what it would write. It adds, in `modules/weather/`:

| File | What it gets |
| --- | --- |
| `module.json` | The route: `/weather/alerts`, title, screen `weather.alerts`, and `requires` if given |
| `bff/pages/alerts.ts` | The data loader `alertsPage` and the Zod schema of its state, `AlertsPageState`. With `--requires`, the loader refuses everyone else (`FORBIDDEN`) |
| `bff/index.ts` | The loader registered under `weather.alerts` |
| `bff/schemas.ts` | The state's JSON Schema file, `schemas/weather.alerts.state.schema.json` |
| `screens/weather.alerts.json` | A starting layout: a heading and a line read from the state |
| `bff/pages/alerts.test.ts` | The loader's data matches its schema; the layout reads only what the data has |

Then it runs `npm run schemas:update`. Nothing in `apps/` changes: the BFF serves the new route in
its `pages` query, and the layout is loaded into the registry when the BFF starts. From then on
the layout is changed in the studio like any other.

### Where the data comes from: `--data`

| Choice | Flag | What the loader does | Also written |
| --- | --- | --- | --- |
| Placeholder | `--data own` (the default without a terminal) | Returns a message to replace | Nothing more |
| The module's source | `--source` | Reads the data the module already loads, cached and shared with the module's other pages. In a module with `lookUpPlace`, such as weather, the page follows every search and keeps the place; elsewhere it calls `source.get(city)` through `ctx.modules.<module>`. Shows "not available" when the source has none | A test with a stand-in source |
| A new backend endpoint | `--endpoint /v1/alerts` | Calls the new endpoint through the module's source and its typed client | See below |
| None | `--static` | Nothing: the layout says everything | See below |

The source and endpoint choices are offered only for a module whose `bff/source.ts` has a source
with a `get` method, and, for an endpoint, a backend client from `@weather-sdui/api-clients`.

### A new backend endpoint: `--endpoint`

```powershell
npm run page:new -- alerts --module weather --endpoint /v1/alerts
```

It adds the endpoint end to end, so the page works against the backend stand-in at once:

| File | What it gets |
| --- | --- |
| `contracts/openapi/weather-core.yaml` | `GET /v1/alerts?city=`, answering an `AlertsAnswer` (`{ message }`), and a 503 `Problem` |
| `packages/api-clients/src/weather-core.ts` | `export type AlertsAnswer`. The typed client itself is generated again (`npm run clients:generate`) |
| `modules/weather/bff/source.ts` | An `alerts(query)` method on the source: a typed call with the source's timeout, every failure an answer (`{ ok: false }`) rather than a thrown error. Not cached; add a cache there if it is called often |
| `apps/core-stub/src/app.ts` | A stand-in answer for `/v1/alerts`, so the page works locally. The real backend must answer it as the contract says |
| `modules/weather/bff/pages/alerts.ts` and its test | A loader that calls `source.alerts()`, and a test that runs it against a fake backend: the answer shown, the address asked, and "not available" when the backend is down |

Then describe the real answer in the contract, run `npm run clients:generate`, and use its fields
in the loader and the layout. The generator refuses a path the contract already has: to read an
endpoint the backend already gives, add a method for it to the source yourself, then use `--source`.

The new source method is optional in the source's type (`alerts?()`), so stand-in sources in other
tests need not have it; the loader treats a missing one as "not available".

In Git Bash on Windows, a path argument such as `/v1/alerts` is turned into a Windows path before
Nx sees it: run the command in PowerShell, or put `MSYS_NO_PATHCONV=1` in front of it.

### A static page: `--static`

```powershell
npm run page:new -- about --module weather --static
```

For a page with no data of its own, such as help, about or terms: everything it shows is in its
layout. It adds only:

| File | What it gets |
| --- | --- |
| `module.json` | The route |
| `screens/weather.about.json` | A layout with a heading and a paragraph, and no `state` |
| `bff/index.ts` | `'weather.about': noData`, with `noData` imported from `@weather-sdui/sdui-contract` |

`noData` is the contract's loader for such pages: it calls nothing and adds no state, so there is
no loader file, no state schema and no test of its own. The screen file is still checked against
the contract and every supported renderer by `apps/bff/src/screens/files.test.ts`. With
`--requires`, the page is closed to people without that permission: the BFF checks a route's
`requires` for every page, whether or not its loader checks anything.

To show or hide the page with a feature flag, add `"flag": { "key": "<module>-page-<name>",
"default": true }` to its route in `module.json`, and the key to `apps/flags/flags.json`
([features.md](features.md#pages-behind-a-flag)).

The generator refuses a path or screen the module already has, and a name that is not lowercase
letters, digits and hyphens. Its own tests (`tools/generators/page/generator.test.ts`) run it
against the real weather module, so they fail if the files it edits change shape.

## In the studio: New page

1. **Screens → New page.** Give it a title (the menu entry), and choose **Data from**: one of the
   screens a module loads, such as Weather (`weather.home`) or Station readings
   (`weather.station`). The address and screen id follow the title, such as `/weather/today` and
   `weather.today`; both can be changed.
2. **Start from** a copy of that screen's live layout, which already shows its data, or a blank
   page with a heading.
3. **Make page** saves it as version 1, a **draft**. The editor opens on it: change the layout,
   preview it with real data as each persona, and save more drafts. No app sees it yet.
4. **Publish** makes it live. The BFF adds it to its `pages` list, so the website's menu, its
   start page and the phone app's tabs show it, and its address works. No deploy and no release.

The route is in the layout itself, in a `page` block:

```json
{
  "screenId": "weather.today",
  "page": { "path": "/weather/today", "title": "Today", "dataFrom": "weather.home" },
  "rev": "weather.today@v1",
  "maxAgeSec": 60,
  "spec": { "root": "page", "elements": { } }
}
```

So the page's address and title are versioned with its layout: changing the title is a new
version, and rolling back the layout rolls back the title too.

### Hiding, taking down and deleting a page

A studio page's editor has an **In the apps** panel:

| Action | What happens | Undo |
| --- | --- | --- |
| **Hide from menus** | A new version of the live layout with `"hidden": true` in its `page` block, published at once. The page leaves the website's menu, its start page and the phone app's tabs, but its address still works, such as for a link from another page | **Show in menus**, another new version |
| **Take down** | Nothing is live any more (`liveVersion` 0): the page leaves the menus and its address shows "There is no such page". Every version is kept | Publish any version |
| **Delete page** | Only once it is taken down, and has no variants. The page and all its versions are removed for good; its change log is kept, ending with `delete`. The screen id is free again | None |

Take down and Delete ask first. All three are for studio pages only: a module's pages are part
of its code and its release, so they are changed there.

### What the BFF checks

On **Make page**, **Save as draft** and again on **Publish** (another page may have taken the
address in between):

- `dataFrom` is a screen a module loads. A static page's screen counts: a studio page with data
  from it is a page with no data, whose content is all in its layout. The page can show nothing that loader does not load.
- If that screen's own page needs a permission, the new page asks for the same one in `requires`.
  The studio fills it in. Its loader checks the permission as well, so the page cannot get round it.
- The address is not a module page's, and not another published studio page's. It has one to
  three lowercase parts and does not start with a part the apps keep (`/api`, `/_next`, `/auth`,
  `/graphql`, `/admin`, `/vitals`, `/health`).
- The screen id is new, and is not one a module loads.
- Only the default layout has a `page` block. A variant takes its page from the default layout,
  and a studio page keeps its block in every version.

### How a studio page is served

```
App: screen(id: "weather.today")
  └─ BFF: is weather.today a published studio page?   (the pages list, cached like layouts)
       ├─ needs a permission the person lacks → FORBIDDEN (checked for module pages too, from module.json)
       ├─ layout: weather.today's live version (or the persona's variant of it)
       ├─ data:   the weather.home loader, with the same params
       └─ merge, check against the contract, remove parts the persona may not have → the app
```

A button on the page that calls a mutation, such as Refresh or Change units, rebuilds the screen
its data comes from (`weather.home`). The apps send the screen they show in an `x-sdui-page`
header, and when that is a studio page with data from that screen, the BFF answers with the studio
page, so it keeps its own layout. The website forwards this header through `/api/graphql`.

## The pages query

```graphql
{ pages { path title screenId module requires source hidden } }
```

Every page in menu order: the modules' pages from `module.json`, then the published studio pages
by address. `source` is `module` or `studio`. Both apps build their menus from it, and leave out
the hidden pages and the pages whose `requires` the person lacks; the BFF refuses those screens
anyway. A hidden page is still in the list, so its address works.

- **Website:** `apps/web/src/bff.ts` `fetchPages()`, once per request. When the BFF does not
  answer, the menu falls back to the modules' own pages.
- **Phone app:** `apps/mobile/src/bff.ts` `fetchPages()` when the app starts. Until it answers,
  the app shows the modules' own pages. A page of a module the app does not have is left out.

The header itself stays fixed code in each app; only the list of links comes from the BFF.

## Folder structure

```
tools/generators/
├─ generators.json                    The generators Nx offers: page
└─ page/
   ├─ generator.cjs                   Writes the route, loader, layout, schema entry and test
   ├─ schema.json                     Its options: module, name, title, path, requires, data, source, endpoint, static
   └─ generator.test.ts               Runs it against the real weather module

apps/bff/src/
├─ screens/pages.ts                   The pages list; the checks on a studio page
├─ screens/builder.ts                 Fills a studio page from its dataFrom loader; answers mutations with the page
├─ graphql/schema.ts                  Query.pages
└─ admin/                             createPage, dataSources, ScreenSummary.page; the checks on save and publish

apps/studio/
├─ app/pages/new/page.tsx             The New page form, with the data sources from the BFF
└─ src/NewPageForm.tsx

packages/sdui-contract/src/screen.ts  PageInfo: the page block's rules
packages/screen-registry/src/         create(): a new screen as a draft; unpublish(): take one down; remove(): delete one that is not live
```

## Tests

| What | Where |
| --- | --- |
| The page block's rules | `packages/sdui-contract/src/contract.test.ts` |
| A new screen is a draft, not live, with nothing to roll back to | `packages/screen-registry/src/registry.test.ts` |
| Pages listed only once published; served with the data source's data; mutations answered with the page; refused paths, sources, permissions and names | `apps/bff/src/app.test.ts`, "studio pages" |
| The generator's files for each data choice and its prompts, against the real module | `tools/generators/page/generator.test.ts` |
| A static page is its layout alone, and its route's permission is enforced | `apps/bff/src/app.test.ts`, "static pages" |
| Make a page in the studio, publish it, find it in the website's menu and the phone app's tabs; a guest is refused; hide it, take it down and delete it | `e2e/tests/studio-pages.spec.ts` |
| Hide, take down, put back and delete through the admin API; refused for module screens | `apps/bff/src/app.test.ts`, "studio pages" |
| Taking down and deleting in the registry: versions kept, then removed; the change log kept | `packages/screen-registry/src/registry.test.ts` |

## Not built

- **Ordering the menu.** Module pages come first, then studio pages by address.
- **Pages with data from more than one loader.** A page shows one screen's data. Combining
  sources would need a data-source catalogue in the BFF, with its own rules for params and caching.
- **Review before publishing.** As with layouts, anyone with the studio can publish.
