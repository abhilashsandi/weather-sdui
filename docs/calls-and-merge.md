# How calls are made, and how the layout is merged with live data

This document follows real requests through the system and shows the JSON at each step. The
weather values come from a real run, so yours will differ.

For the layers and folders, see [architecture.md](architecture.md). For the technologies, see
[technologies.md](technologies.md).

## Who calls whom

There are four kinds of call. All GraphQL goes through Hono to Apollo Server in the BFF.

| # | When | From | To | What |
| --- | --- | --- | --- | --- |
| 1 | A page opens | Next.js server | BFF `/graphql` | `screen` query |
| 2 | A button is pressed | Browser | Next.js `/api/graphql`, then BFF `/graphql` | A mutation, such as `findWeather` |
| 3 | The BFF needs weather it has not cached | BFF | The weather backend, `GET /v1/weather?city=<city>` | REST, through the client generated from its OpenAPI contract |
| 4 | The backend calls the partner | Weather backend (`apps/core-stub`) | `https://wttr.in/<city>?format=j1` | Plain HTTP GET |

```
Page open:     Next.js server ───────────────────────────────▶ BFF ──▶ weather backend ──▶ wttr.in
Button:        Browser ──▶ Next.js /api/graphql ──(forward)──▶ BFF ──▶ weather backend ──▶ wttr.in
Mobile app:    Phone ────────────────────────────────────────▶ BFF ──▶ weather backend ──▶ wttr.in
```

The browser never calls the BFF or wttr.in itself. `apps/web/app/api/graphql/route.ts` passes
browser calls on, and reads the BFF's address (`BFF_URL`) at run time.

The mobile app sends calls 1 and 2 itself, straight to the BFF's `/graphql`: the same screen
query and the same mutation documents, with `platform: "ios"` or `"android"` in `ctx` and the
`x-sdui-platform` header. The BFF answers it with the same JSON. See [mobile.md](mobile.md).

## Call 1: opening a page

Opening `http://localhost:3200/weather?city=Dallas`:

1. Next.js finds `/weather` in the BFF's `pages` list (from the weather module's `module.json`;
   a page made in the studio comes from its layout's `page` block), which names the screen
   `weather.home`.
2. The query string becomes the screen's params: `{ "city": "Dallas" }`. The app adds its
   context: its platform and its renderer version, which decides which screen version it gets.
3. The Next.js server (`apps/web/src/bff.ts`) posts this to `http://<BFF_URL>/graphql`:

```json
{
  "query": "query Screen($id: ID!, $ctx: ClientContext!, $params: JSON) { screen(id: $id, ctx: $ctx, params: $params) { schemaVersion screenId rev version hash minRenderer maxAgeSec source params spec } }",
  "variables": { "id": "weather.home", "ctx": { "platform": "web", "rendererVersion": "1.2.0" }, "params": { "city": "Dallas" } }
}
```

4. The BFF answers with the whole screen (shortened here; the merge section shows `spec` in full):

```json
{
  "data": {
    "screen": {
      "schemaVersion": 1,
      "screenId": "weather.home",
      "rev": "weather.home@v1",
      "maxAgeSec": 600,
      "source": "template",
      "params": { "city": "Dallas", "units": "F" },
      "spec": { "root": "page", "elements": { "...": "..." }, "state": { "...": "..." } }
    }
  }
}
```

5. Next.js renders it to HTML with json-render and sends the page. In the browser, React takes
   over the same screen, so the buttons work.

`params` comes back filled in: `units` defaulted to `F`. The page keeps these params, and puts them
in the address after every change, so a reload or a shared link shows the same thing.

## Call 2: pressing a button

The "Show in °C" button is stored like this in the layout:

```json
"to-celsius": {
  "type": "Button",
  "props": { "label": "Show in °C", "emphasis": "secondary" },
  "visible": { "$state": "/query/units", "eq": "F" },
  "on": {
    "press": {
      "action": "callMutation",
      "params": {
        "name": "changeUnits",
        "variables": { "by": { "$state": "/query/by" }, "city": { "$state": "/query/city" }, "zip": { "$state": "/query/zip" }, "units": "C" }
      }
    }
  }
}
```

When it is pressed:

1. The button calls `emit('press')`. json-render reads `on.press` and fills in each `$state` from the
   screen's state: `{ "$state": "/query/city" }` becomes `"Dallas"`. `by` says which feature the
   screen shows (`city` or `zip`, see [features.md](features.md)), and each feature's field is sent.
2. json-render calls our `callMutation` handler (`packages/sdui-renderer-core/src/actions.ts`) with
   `{ "name": "changeUnits", "variables": { "by": "city", "city": "Dallas", "zip": "", "units": "C" } }`. The handler checks
   it with Zod and refuses a second identical call while the first is running.
3. The website looks up `changeUnits` in the weather module's `mutations.ts` and posts to
   `/api/graphql`:

```json
{
  "query": "mutation ChangeUnits($city: String!, $units: TemperatureUnit!) { changeUnits(city: $city, units: $units) { screen { schemaVersion screenId rev maxAgeSec source params spec } message tone } }",
  "variables": { "city": "Dallas", "units": "C" }
}
```

4. The route handler forwards it, with the browser's cookie, to the BFF. The resolver builds the
   screen again for the new params, and the BFF answers with an `ActionReply`:

```json
{
  "data": {
    "changeUnits": {
      "message": null,
      "tone": null,
      "screen": {
        "rev": "weather.home@v1",
        "params": { "city": "Dallas", "units": "C" },
        "spec": { "state": { "status": "ok", "query": { "city": "Dallas", "units": "C" }, "weather": { "temperature": "12°C", "...": "..." } }, "...": "..." }
      }
    }
  }
}
```

5. The website updates the screen in place ([rendering.md](rendering.md)), shows a toast only if the reply has a message, and changes the address to
   `?city=Dallas&units=C`. Now `/query/units` is `"C"`, so the "Show in °F" button shows instead.

The reply decides what happens next. The screen JSON says *which* mutation to run; the BFF says
*what* to show afterwards. That is why actions have no `onSuccess` or `onError`.

## The hourly chart: no call of its own

The chart is part of the screen, so it needs no call. Its points arrive in the screen's state with
everything else, as numbers in the chosen unit:

```json
"weather": {
  "unit": "°F",
  "hourly": [
    { "time": "00:00", "temperature": 51, "rainChance": 0, "description": "Clear" },
    { "time": "03:00", "temperature": 52, "rainChance": 0, "description": "Clear" }
  ]
}
```

The layout's `HourlyChart` element reads them with `{ "$state": "/weather/hourly" }`. Changing the
city or the units is one mutation, whose new screen carries new points.

Hand-built screens and agents can still ask for the same data as typed GraphQL fields:

```graphql
query HourlyWeather($city: String!, $units: TemperatureUnit) {
  weather(city: $city, units: $units) {
    __typename
    ... on WeatherReport { units hours { time temperature rainChance description } }
    ... on WeatherUnavailable { message }
  }
}
```

A city that cannot be found comes back as an answer, not an error:

```json
{ "data": { "weather": { "__typename": "WeatherUnavailable", "problem": "CITY_NOT_FOUND", "message": "We could not find that city." } } }
```

## Call 3: the weather backend

The weather source (`modules/weather/bff/source.ts`) calls the backend only when it has no fresh
copy, through the client generated from `contracts/openapi/weather-core.yaml`:

```ts
const { data, error, response } = await client.GET('/v1/weather', { params: { query: { city } } });
```

| The backend answers | The source returns | Kept in the cache |
| --- | --- | --- |
| 200 with a `WeatherReport` | `{ ok: true, report }` | 10 minutes |
| 404 `CITY_NOT_FOUND` | `{ ok: false, reason: 'not_found' }` | 1 minute |
| 400 `INVALID_CITY` | `{ ok: false, reason: 'invalid' }` | Not kept |
| 503 `PARTNER_UNAVAILABLE`, or no answer in 8 s | `{ ok: false, reason: 'unavailable' }` | Not kept |

Several requests for the same city at once share one call.

## Call 4: wttr.in

The backend's partner adapter (`apps/core-stub/src/adapters/wttr/client.ts`) calls:

```
GET https://wttr.in/Dallas?format=j1
User-Agent: weather-sdui/0.1
```

An airport code goes as itself, in lower case (`GET https://wttr.in/dfw?format=j1`), and a
latitude and longitude as `32.78,-96.8`. A zip code goes as `75201,us` (`GET https://wttr.in/75201%2Cus?format=j1`). wttr.in reads a bare
number as a place name anywhere in the world, and `75201` alone is a town in Estonia. The report
keeps the zip code as the city's id.

| wttr.in answers | The backend answers |
| --- | --- |
| JSON that passes the Zod check | 200 with the canonical `WeatherReport` |
| Text such as `location not found`, even with status 500 | 404 `CITY_NOT_FOUND` |
| Another error or a timeout (4 s) | Tries once more, then 503 `PARTNER_UNAVAILABLE` |

### Everything wttr.in gives

The canonical `WeatherReport` carries every reading in wttr.in's reply, under the backend's own
names, so a new page can use any of them without changing the backend. The fields the first
screens used are required; the rest are optional, and left out when wttr.in does not send one.

| Part | Fields |
| --- | --- |
| `city` | `id`, `name`, `region`, `country`, `latitude`, `longitude`, `population` |
| `current` | Temperature and feels-like (F and C), `description`, `humidity`, wind (mph, km/h, compass point, degrees), `uvIndex`, visibility (miles, km), `cloudCover`, pressure (mb, inches), precipitation (mm, inches), `weatherCode` |
| `days[]` (today and the next two) | `date`, high, low and average (F and C), `description`, `rainChance`, `sunrise`, `sunset`, `moonrise`, `moonset`, `moonPhase`, `moonIllumination`, `sunHours`, `snowCm`, `uvIndex`, and `hours`: the day every three hours |
| `hours[]` and `days[].hours[]` | Temperature, feels-like, dew point, heat index and wind chill (F and C); wind and gusts (mph, km/h), direction and degrees; `humidity`, `cloudCover`, pressure, precipitation, visibility, `uvIndex`, `weatherCode`, `description`; the chance of rain, snow, thunder, fog, frost, sunshine, overcast, wind, high temperature and staying dry; solar and diffuse radiation |

`hours` is today's, the same as `days[0].hours`. Left out on purpose: wttr.in's image links (the
apps draw their own) and its echo of the request.

What wttr.in does not give: **past weather** (it starts today) and **official alerts**. A history
page needs a provider with past data, and an alerts page one with warnings, each behind its own
adapter and endpoint (`npm run page:new -- <name> --endpoint /v1/<name>`, [pages.md](pages.md)). Alerts
made from the forecast itself, such as a high chance of thunder or frost in the next hours, can use
what is here.
| JSON in another shape | 503 `PARTNER_UNAVAILABLE` at once: asking again would get the same reply |

## Headers on every call

| Header | Set by | What it is for |
| --- | --- | --- |
| `content-type: application/json` | The caller | Apollo Server refuses GraphQL posts without it, which blocks cross-site form attacks |
| `cookie: sid=...` / `set-cookie: sid=...` | Hono | An anonymous session. The rate limit counts per session. `HttpOnly`, and `Secure` in production |
| `cookie: auth=...` | The website's `/api/auth/sign-in` | The demo sign-in's signed token: the persona ([personas.md](personas.md)). `HttpOnly`; the website passes it on with every screen query |
| `authorization: Bearer ...` | The phone app | The same token, from `POST /auth/sign-in`, for an app without cookies |
| `x-request-id` | Hono | One id per request, also in every BFF log line for it |
| `x-sdui-page` | Both apps, on mutations | The screen shown. On a page made in the studio, the reply is that page rather than the screen its data comes from ([pages.md](pages.md)) |

A session over 120 requests a minute gets `429 Too many requests`.

## How the stored layout is merged with live data

The weather page is built fresh on every request from two pieces that never mix in storage: the
**layout** (a document in the screen registry) and the **data** (from wttr.in).

### Piece 1: the stored layout

The live version of `weather.home` in the screen registry is a json-render spec with no weather in
it. It starts as `modules/weather/screens/weather.home.json` and is edited in the studio; the
registry sets `rev` to the version. Text that depends on the weather says where to find it:

```json
{
  "screenId": "weather.home",
  "rev": "weather.home@v1",
  "maxAgeSec": 600,
  "spec": {
    "root": "page",
    "state": {
      "status": "loading",
      "form": { "city": "" },
      "query": { "city": "", "units": "F" },
      "notice": { "title": "", "message": "" }
    },
    "elements": {
      "page": { "type": "Stack", "props": { "gap": "lg" }, "children": ["hero", "controls", "notice", "now", "forecast"] },
      "hero": {
        "type": "Hero",
        "props": {
          "title": { "$state": "/weather/place" },
          "value": { "$state": "/weather/temperature" },
          "summary": { "$state": "/weather/summary" },
          "caption": { "$state": "/weather/observed" }
        },
        "visible": { "$state": "/status", "eq": "ok" }
      },
      "notice": {
        "type": "Alert",
        "props": { "tone": "warning", "title": { "$state": "/notice/title" }, "message": { "$state": "/notice/message" } },
        "visible": { "$state": "/status", "neq": "ok" }
      },
      "...": "the controls, details and forecast cards"
    }
  }
}
```

The `state` here holds starting values only. The BFF reads this file through the screen store on
every request, so an edit shows on the next load.

### Piece 2: the data

The module's data loader (`modules/weather/bff/screen-data.ts`) gets the weather and turns it
into text ready to show. Three steps change the values:

| wttr.in field | After the adapter (`map.ts`) | In state (`screen-data.ts`) |
| --- | --- | --- |
| `current_condition[0].temp_F: "53"` | `current.tempF: 53` | `weather.temperature: "53°F"` (or `"12°C"`) |
| `weatherDesc[0].value: "Clear"` and `FeelsLikeF: "49"` | `description`, `feelsLikeF: 49` | `weather.summary: "Clear, feels like 49°F"` |
| `nearest_area[0].region: "Texas"`, plus the city asked for | `city.region: "Texas"` | `weather.place: "Dallas, Texas"` |
| `weather[0].maxtempF: "62"`, `date: "2026-12-09"` | `days[0].highF: 62` | `weather.days[0]: { "day": "Today", "high": "62°F", ... }` |

It returns this, for Dallas in °F:

```json
{
  "params": { "city": "Dallas", "units": "F" },
  "state": {
    "status": "ok",
    "form": { "city": "Dallas" },
    "query": { "city": "Dallas", "units": "F" },
    "notice": { "title": "", "message": "" },
    "weather": {
      "place": "Dallas, Texas",
      "temperature": "53°F",
      "summary": "Clear, feels like 49°F",
      "observed": "Measured at 02:19 AM UTC",
      "humidity": "49%",
      "wind": "6 mph",
      "windDirection": "From the WNW",
      "uv": "0",
      "visibility": "6 mi",
      "sunrise": "07:18 AM",
      "sunset": "Sunset 05:21 PM",
      "days": [
        { "day": "Today", "date": "Dec 9", "high": "62°F", "low": "46°F", "summary": "Sunny", "rain": "16%" },
        { "day": "Tomorrow", "date": "Dec 10", "high": "61°F", "low": "49°F", "summary": "Sunny", "rain": "2%" },
        { "day": "Friday", "date": "Dec 11", "high": "67°F", "low": "46°F", "summary": "Sunny", "rain": "4%" }
      ]
    }
  }
}
```

All formatting happens here, on the server: units, rounding, day names. The screen only shows
text, so it needs no logic.

### Step 3: the BFF merges them

`apps/bff/src/screens/builder.ts` puts the data into the layout's state:

```ts
spec: { ...template.spec, state: { ...template.spec.state, ...data.state } }
```

- **Elements are not touched.** They are exactly what the file says.
- **State is merged one level deep.** Each top-level key from the data (`status`, `form`, `query`,
  `notice`, `weather`) replaces the layout's key of the same name. A key only the layout has keeps
  the layout's value. So the layout sets starting values, and the data overrides them.

Then the BFF:

1. wraps the spec with `schemaVersion`, `screenId`, `rev` (from the file), `maxAgeSec` and `params`;
2. checks the whole screen with Zod against the contract: known components, valid props, allowed
   actions, a tree without loops. A screen that fails is never sent;
3. when `status` is `ok`, lists any `$state` path the screen reads that its state lacks, and logs
   it. A missing value would show as an empty spot.

### Step 4: json-render fills it in, in the browser and on the server

json-render resolves each reference as it draws, using the JSON Pointer path:

| In the layout | Read from state | Drawn |
| --- | --- | --- |
| `"title": { "$state": "/weather/place" }` | `weather.place` | **Dallas, Texas** |
| `"value": { "$state": "/weather/temperature" }` | `weather.temperature` | **53°F** |
| `"high": { "$state": "/weather/days/1/high" }` | `weather.days[1].high` | **61°F** |
| `"visible": { "$state": "/status", "eq": "ok" }` | `status` is `"ok"` | The hero shows |
| `"visible": { "$state": "/status", "neq": "ok" }` | `status` is `"ok"` | The notice hides |
| `"value": { "$bindState": "/form/city" }` | `form.city` | The text box shows **Dallas**, and typing changes `form.city` |

### When there is no weather

For a city wttr.in does not know, the data loader returns no `weather`, a different `status` and a
notice:

```json
{
  "status": "not_found",
  "form": { "city": "Zzqqxx Nowhere" },
  "query": { "city": "Zzqqxx Nowhere", "units": "F" },
  "notice": {
    "title": "We could not find that city",
    "message": "Check the spelling, or add the state or country, such as \"Paris, France\"."
  }
}
```

The same layout then shows the notice and hides the hero, details and forecast, through their
`visible` conditions. The city box and buttons stay, so the person can try again. No GraphQL error
is involved: this is an expected answer.

| `status` | Cause | The page shows |
| --- | --- | --- |
| `ok` | Weather found | Hero, details, forecast, hourly chart (all from the layout) |
| `invalid` | The city has characters that are not allowed, or the zip code is not 5 digits, or it is empty | "Check the city name" or "Check the zip code", with the reason |
| `not_found` | wttr.in does not know the place | "We could not find that city" |
| `unavailable` | wttr.in failed twice or timed out | "Weather is unavailable right now" |

GraphQL errors are kept for real faults: an unknown screen id, or a screen that fails the
contract check.

## Checks along the way

| Where | What is checked | With |
| --- | --- | --- |
| Partner adapter | wttr.in's reply has every field used, with numbers | Zod, `apps/core-stub/src/adapters/wttr/schema.ts` |
| Backend contract | Every backend answer matches the OpenAPI schema | `apps/core-stub/src/core.test.ts`; the client is typed from the same file |
| Data loader | The chosen feature's input (city name or zip code) and units | Zod, each feature's `input.ts` |
| Screen store | The stored file is a valid layout | Zod, `ScreenTemplate` |
| BFF, before sending | The merged screen meets the contract | Zod, `Screen` |
| BFF, GraphQL | Query shape, types, depth of 8 or less | Apollo Server, `limits.ts` |
| BFF, before replying | Parts the app's renderer is too old for become their fallbacks | `specFor` |
| Browser, before drawing | Fallbacks for unknown components; unknown components without one, unknown props, invalid props or actions left out; loops stopped | `sanitizeSpec` |
| Browser, before acting | The action's params, after `$state` is filled in | Zod, action handlers |

## Caching

| What | Where | For how long |
| --- | --- | --- |
| Weather per city | The BFF's weather source, in memory | 10 minutes; "not found" 1 minute; failures not kept |
| The stored layout | In the BFF, per screen | 30 seconds, cleared at once when this BFF publishes a new version |
| The finished screen | Not cached | Built on every request |

`maxAgeSec` (600, or 0 when there is no weather) says how long a client could reuse a screen; this
POC does not use it yet. **Refresh** runs `refreshWeather`, which skips the weather cache once.
