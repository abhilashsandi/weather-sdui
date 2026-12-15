# Add a page or an API, step by step

How to add a page, connect an API, and check the work in: with the generator, by hand, and with or
without an AI assistant. The code here was run as written. [pages.md](pages.md) is the reference
behind it.

## Pick your route

| What you have | Route | Code? | Goes live |
| --- | --- | --- | --- |
| Data the app already loads, shown differently | [A. In the studio](#a-in-the-studio-no-code) | None | When you publish |
| Data the app already loads, with your own rules | [B. Generator](#b-with-the-generator) or [C. by hand](#c-by-hand) | Small | With a BFF release |
| A **new** endpoint on the weather backend | [D. A new API](#d-a-new-api) | Yes | With a BFF release |
| An **existing** API from another team | [E. An existing API](#e-an-existing-api) | Yes | With a BFF release |
| No data, such as help or terms | [B](#b-with-the-generator), with `--static` | Almost none | With a BFF release |

The website and the phone app need **no change** for any of these. They ask the BFF which pages
exist and draw what it sends.

## What a page is made of

```
API ──▶ source ──▶ loader ──▶ state ──▶ layout ──▶ website and phone app
        calls it    picks and   the data   what is     draw it
                    words it    it offers  shown where
```

| Part | File, for a page called `wind` | Written by |
| --- | --- | --- |
| Route: address and menu title | `modules/weather/module.json` | You or the generator |
| Loader and the shape of its state | `modules/weather/bff/pages/wind.ts` | You or the generator |
| Loader's test | `modules/weather/bff/pages/wind.test.ts` | You or the generator |
| Layout | `modules/weather/screens/weather.wind.json` | You or the generator, later the studio |
| Registration | `modules/weather/bff/index.ts` and `bff/schemas.ts` | You or the generator |
| State's JSON Schema | `modules/weather/schemas/weather.wind.state.schema.json` | `npm run schemas:update`. Never by hand |
| Which app versions can draw it | `apps/bff/src/screens/__snapshots__/files.test.ts.snap` | `npm run check`. Never by hand |

Before you start, once: `npm run setup`, then `npm run check` passes.

## A. In the studio, no code

1. Open http://localhost:3300 and choose **New page**.
2. Give it a title, and choose **Data from**: the screen whose data it shows.
3. In **Outline**, add components, move them and fill in their props. Tick **Live data** on a prop
   to show a field. Every field the weather backend sends is in the list, under `/report`.
4. **Save as draft**, then **Publish**. It is in the menus on the next visit.

There is nothing to check in: the page is in the screen registry, with its own versions and
rollback. It is in that environment's database only, not in git.

## B. With the generator

```
npm run page:new -- wind --module weather --title "Wind" --source
```

It writes every part in the table above and runs `schemas:update`. Run `npm run page:new` alone to be
asked instead.

| Flag | The page's data |
| --- | --- |
| `--source` | What the module already loads: the weather |
| `--endpoint /v1/pollen` | A new API ([D](#d-a-new-api)) |
| `--static` | None |
| none of them | A placeholder message to replace |

The page already follows every search (city, zip code, airport, latitude and longitude) and keeps the
place for the next page. What you still do:

1. **Choose the fields.** In `bff/pages/wind.ts`, add them to `WindPageState` and fill them in.
2. **Show them** in `screens/weather.wind.json`.
3. Run `npm run schemas:update`, then [check it in](#check-it-in).

## C. By hand

The same page without the generator. Copy these, then change the names and fields.

**1. The loader:** `modules/weather/bff/pages/wind.ts`

```ts
import type { ScreenData } from '@weather-sdui/sdui-contract';
import { z } from 'zod';
import { lookUpPlace } from '../screen-data.js';

/** The data screens/weather.wind.json reads. */
export const WindPageState = z.strictObject({
  status: z.enum(['ok', 'unavailable']),
  place: z.string(),
  message: z.string(),
  speed: z.string(),
  direction: z.string(),
});
export type WindPageState = z.infer<typeof WindPageState>;

/** Loads the data for weather.wind, for the place the weather page was searched for. */
export const windPage: ScreenData = async (params, ctx) => {
  const found = await lookUpPlace(params, ctx);
  if ('off' in found || !found.report) {
    const state: WindPageState = { status: 'unavailable', place: '', message: 'The wind is not available for this place.', speed: '', direction: '' };
    // 0: not kept by caches, so the next visit tries again.
    return { params: found.out, state, maxAgeSec: 0 };
  }
  const { current } = found.report;
  const state: WindPageState = {
    status: 'ok',
    place: found.feature.heading(found.report, found.value).place,
    message: '',
    speed: found.units === 'C' ? `${Math.round(current.windKmph)} km/h` : `${Math.round(current.windMph)} mph`,
    direction: current.windDirection,
  };
  return { params: found.out, state, report: found.report, maxAgeSec: 300 };
};
```

`params: found.out` carries the place to the next page. `report` lets the studio show any other
field without more code.

**2. The layout:** `modules/weather/screens/weather.wind.json`. `state` holds a starting value for
every field of `WindPageState`.

```json
{
  "screenId": "weather.wind",
  "rev": "weather-wind-1",
  "maxAgeSec": 300,
  "spec": {
    "root": "page",
    "state": { "status": "loading", "place": "", "message": "", "speed": "", "direction": "" },
    "elements": {
      "page": { "type": "Stack", "props": { "gap": "lg" }, "children": ["heading", "message", "cards"] },
      "heading": { "type": "Heading", "props": { "text": "Wind", "subtitle": { "$state": "/place" } } },
      "message": {
        "type": "Text",
        "props": { "text": { "$state": "/message" } },
        "visible": { "$state": "/status", "eq": "unavailable" }
      },
      "cards": {
        "type": "Grid",
        "props": { "minWidth": "narrow" },
        "visible": { "$state": "/status", "eq": "ok" },
        "children": ["speed", "direction"]
      },
      "speed": { "type": "Stat", "props": { "label": "Speed", "value": { "$state": "/speed" } } },
      "direction": { "type": "Stat", "props": { "label": "From", "value": { "$state": "/direction" } } }
    }
  }
}
```

**3. Register the loader** in `modules/weather/bff/index.ts`:

```ts
import { windPage } from './pages/wind.js';
// in weatherModule:
screens: { /* the others */ 'weather.wind': windPage },
```

**4. Register its state** in `modules/weather/bff/schemas.ts`, next to the others:

```ts
import { WindPageState } from './pages/wind.js';
// in files:
'schemas/weather.wind.state.schema.json': {
  $schema: DRAFT,
  title: 'weather.wind state',
  description: 'The data the BFF puts into screens/weather.wind.json.',
  ...withoutDraft(z.toJSONSchema(WindPageState, { io: 'output' })),
},
```

**5. Add the route** to `routes` in `modules/weather/module.json`. This puts it in the menus.

```json
{ "path": "/weather/wind", "title": "Wind", "screen": "weather.wind", "widgets": [] }
```

- For a page only some people may open, add `"requires": "weather.station"`.
- To switch the page on and off without a release, add
  `"flag": { "key": "weather-page-wind", "default": false }`, and list the key in
  `apps/flags/flags.json`.

**6. Write a test:** copy `bff/pages/outlook.test.ts` to `wind.test.ts`. Cover a normal answer, a
search that is not a city, the backend being down, and the layout reading only what the data has.

**7.** Run `npm run schemas:update`, then [check it in](#check-it-in).

## D. A new API

For an endpoint that does not exist yet. Agree its shape first: the contract file is that agreement,
and the typed client comes from it.

**With the generator**, which also adds a stand-in answer, so the page works before the real API does:

```
npm run page:new -- pollen --module weather --title "Pollen" --endpoint /v1/pollen
```

In Git Bash on Windows, put `MSYS_NO_PATHCONV=1` in front, or `/v1/pollen` becomes a Windows path.

Then:

1. Describe the real answer under `PollenAnswer` in `contracts/openapi/weather-core.yaml`. The
   generated one holds only `message`.
2. Run `npm run clients:generate`. TypeScript now points at what no longer fits.
3. Return sample values of the new shape from the stand-in, in `apps/core-stub/src/app.ts`.
4. Use the fields in `bff/pages/pollen.ts` and the layout, then run `npm run schemas:update`.

The generated loader finds the place from any search, then asks the new API for that place's city. If
the API takes something else, such as latitude and longitude, change that line: [E](#e-an-existing-api)
shows how.

**By hand**, the same six places:

| Step | File | Add |
| --- | --- | --- |
| 1 | `contracts/openapi/weather-core.yaml` | The path, its parameters and its answer |
| 2 | | Run `npm run clients:generate` |
| 3 | `packages/api-clients/src/weather-core.ts` | `export type PollenAnswer = components['schemas']['PollenAnswer'];` |
| 4 | `modules/weather/bff/source.ts` | A method that calls it. Like `get`, it never throws: a failure is `{ ok: false }` |
| 5 | `apps/core-stub/src/app.ts` | A stand-in answer |
| 6 | The page | [C](#c-by-hand), calling `source.pollen()` in its loader |

**When the real API is ready:** start the BFF with `WEATHER_CORE_URL` set to its address. No code
changes, as long as it answers what the contract says.

## E. An existing API

For a service another team already runs, at its own address. The example is an air quality service
that answers `GET /v1/air-quality?lat=&lon=` with `{ "index": 42, "level": "Good" }`. The generator
does not cover this one.

**Before you start, find out:** its OpenAPI file, its address for each environment, how to sign in to
it, its rate limit, and whether your computer can reach it (a VPN may be needed).

**1. Save its contract** as `contracts/openapi/air-quality.yaml`. If the team has an OpenAPI file, use
it. If not, describe only the endpoints and fields you use.

**2. Generate a typed client.** In `packages/api-clients/package.json`, add the new file to
`generate`:

```json
"generate": "openapi-typescript ../../contracts/openapi/weather-core.yaml -o src/generated/weather-core.ts && openapi-typescript ../../contracts/openapi/air-quality.yaml -o src/generated/air-quality.ts"
```

Add `packages/api-clients/src/air-quality.ts`, and `export * from './air-quality.js';` to
`src/index.ts`. Then run `npm run clients:generate`.

```ts
import createClient from 'openapi-fetch';
import type { components, paths } from './generated/air-quality.js';

export type AirQuality = components['schemas']['AirQuality'];

/** A typed client for the air quality service, generated from contracts/openapi/air-quality.yaml. */
export const createAirQualityClient = ({ baseUrl, fetch: send }: { baseUrl: string; fetch?: typeof fetch }) =>
  createClient<paths>({ baseUrl, ...(send && { fetch: send }) });
```

Have `src/contract.test.ts` check the new file too: wrap its tests in
`describe.each(['weather-core', 'air-quality'])` and use the name in both paths.

**3. Wrap it in a source:** `modules/weather/bff/air-source.ts`. It is the only code that calls the
service. It has a time limit and never throws.

```ts
import { createAirQualityClient, type AirQuality } from '@weather-sdui/api-clients';

export type AirResult = { ok: true; air: AirQuality } | { ok: false; detail: string };

export interface AirSource {
  get(lat: number, lon: number): Promise<AirResult>;
}

/** The air quality service. Never throws: every failure is an answer, so a page can say so. */
export function createAirSource({ baseUrl, fetch: send, token, timeoutMs = 8000 }: { baseUrl: string; fetch?: typeof fetch; token?: string; timeoutMs?: number }): AirSource {
  const client = createAirQualityClient({ baseUrl, ...(send && { fetch: send }) });
  return {
    async get(lat, lon) {
      try {
        const { data, response } = await client.GET('/v1/air-quality', {
          params: { query: { lat, lon } },
          headers: token ? { authorization: `Bearer ${token}` } : {},
          signal: AbortSignal.timeout(timeoutMs),
        });
        return data ? { ok: true, air: data } : { ok: false, detail: `status ${response.status}` };
      } catch (error) {
        return { ok: false, detail: error instanceof Error ? error.message : String(error) };
      }
    },
  };
}
```

**4. Give it to the loaders.** In `bff/screen-data.ts`, add `air?: AirSource;` to `WeatherContext`. In
`bff/index.ts`:

```ts
import { createAirSource } from './air-source.js';

const airUrl = process.env.AIR_QUALITY_URL;
const airToken = process.env.AIR_QUALITY_TOKEN;
const air = airUrl ? createAirSource({ baseUrl: airUrl, ...(airToken && { token: airToken }) }) : undefined;
// in weatherModule:
context: (): WeatherContext => ({ source, ...(air && { air }) }),
```

**5. Set its address and token** for the BFF only, in `.env`, which git ignores: `AIR_QUALITY_URL` and
`AIR_QUALITY_TOKEN`. List the names without values in `.env.example`. For Docker, pass them on under
`bff: environment:` in `docker-compose.yml`, as `AIR_QUALITY_URL: ${AIR_QUALITY_URL:-}`. Never put a
token in a layout, the website or the phone app: the BFF makes the call.

**6. Make the page** as in [C](#c-by-hand), with this loader:

```ts
export const airPage: ScreenData = async (params, ctx) => {
  const found = await lookUpPlace(params, ctx);
  const report = 'off' in found ? undefined : found.report;
  const { latitude, longitude } = report?.city ?? {};
  const { air } = ctx.modules.weather as WeatherContext;
  const answer = air && latitude !== undefined && longitude !== undefined ? await air.get(latitude, longitude) : undefined;
  if (!report || 'off' in found || !answer?.ok) {
    if (answer && !answer.ok) ctx.log('air quality did not answer', { detail: answer.detail });
    const state: AirPageState = { status: 'unavailable', place: '', message: 'Air quality is not available for this place.', index: '', level: '' };
    return { params: found.out, state, maxAgeSec: 0 };
  }
  const state: AirPageState = { status: 'ok', place: found.feature.heading(report, found.value!).place, message: '', index: String(answer.air.index), level: answer.air.level };
  return { params: found.out, state, report: answer.air, maxAgeSec: 600 };
};
```

**7. Test it** with a stand-in `fetch` passed to `createAirSource`, never the real service. Check the
address it asks, the token it sends, its answer on the page, and what the page says when it is down.

If your computer cannot reach the service, point `AIR_QUALITY_URL` at a few lines of Node that answer
the sample JSON.

## See it running

1. `npm run build`, then `npm start`. With Docker: `npm run docker:up`, which builds too, or
   `npm run docker:dev`, which picks up each file as you save it.
2. Open http://localhost:3200. The page is in the menu.
3. Search for an airport on the Weather page, then open your page: it shows the same place.
4. Stop the backend and reload: it says the data is not available, and does not break.
5. Look at it on a phone-sized window, and in the phone app (`npm run mobile:web:local`).

A **new** layout file is live as soon as the BFF starts. A **changed** one arrives as a draft: publish
it in the studio.

## Check it in

1. `git switch -c feat/wind-page`
2. `npm run check` (types, unit tests, boundary rules). On a first run it adds your page to
   `files.test.ts.snap`.
3. `npm run build`, then `npm run e2e` (browser tests).
4. `git status`. Commit the generated files too: the `.snap` file, `schemas/`, and for an API
   `packages/api-clients/src/generated/`. **CI fails without them**, because it never writes them.
5. Make sure none of these are in the commit: `.env`, tokens, `dist/`, internal names.
6. `git commit`, with one plain line that says what changed, then why.
7. `git push -u origin feat/wind-page`, open a pull request, and merge when CI passes.

| It fails with | Do this |
| --- | --- |
| A schema file "is out of date" | `npm run schemas:update` |
| "matches the generated client" | `npm run clients:generate` |
| Snapshot mismatch or obsolete, or "not written" in CI | `npm run check` locally, look at the `.snap` change, commit it |
| The layout reads a missing path | Add the field to the page's state, or fix the `$state` path |
| JavaScript is over 200 KB | Something for the BFF or the studio is imported by the website |
| The page is not in the menu | Is the route in `module.json`? Is its flag on? Was the BFF restarted? |
| The page always shows Dallas | The loader reads `params.city` instead of using `lookUpPlace` |

## With and without an AI assistant

Every step above works without one. An assistant writes the same files, so the checks are the same.

| Step | By yourself | With a coding assistant (Claude Code, Copilot) | With Ask Gemini, in the studio |
| --- | --- | --- | --- |
| A page from existing data | [B](#b-with-the-generator) or [C](#c-by-hand) | Yes | No |
| A new or existing API | [D](#d-a-new-api) or [E](#e-an-existing-api) | Yes, given the OpenAPI file | No |
| The layout | Outline or JSON | Yes | Yes, as a change you review |
| Running the checks | You | It can run them. You read the result | The contract check runs by itself |
| Reviewing, publishing, merging | You | **You** | **You** |

Assistants read `AGENTS.md`, and Claude Code also the skills in `.claude/skills/`, so they know the
rules. A prompt that works:

> Follow docs/add-a-page-or-api.md, route E. Add an "Air quality" page at /weather/air. The service's
> OpenAPI file is contracts/openapi/air-quality.yaml. Show the index and the level. Use lookUpPlace.
> Add the tests the guide lists, run npm run check, and show me the result. Do not commit.

Then check what an assistant tends to get wrong:

- Does the page follow every search, or only a city?
- What does it show when the API is down? Try it.
- Do the tests check real values, or only that nothing threw?
- Was a generated file, or a test, edited by hand to make it pass?
- Is there a token, an internal address or an internal name in the change?

Do not paste tokens or private data into an assistant. Ask Gemini sends the layout and the names of
the data fields to Google, never their values.

## Who does what

| | Studio only | Module code | Contract or client | Website or phone app |
| --- | --- | --- | --- | --- |
| A page from existing data, as it is | Yes | | | |
| A page with its own rules | | Yes | | |
| A new API | | Yes | Yes | |
| An existing API | | Yes | Yes | |
| A new kind of component | | | Yes | Yes ([architecture.md](architecture.md#adding-a-component)) |
