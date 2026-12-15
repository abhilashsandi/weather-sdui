# Features

A feature is one thing a person can do, defined in its own folder so it can be changed or turned
off without touching the others. The weather module has four: weather **by city**, **by zip code**,
**by airport** (a 3-letter code, such as DFW) and **by latitude and longitude** (such as
32.78, -96.80). They appear on the same page, `/weather`, as the choices of a "Search by" control.
Each can be turned on or off while the apps run, through a feature flag in the flag service, a
separate service with its own page ([below](#feature-flags)).

## What a feature owns, and what it shares

The features draw almost the same screen, so they share one layout. Each owns only what is
different about it.

| Part | Owned by each feature | Shared by the module |
| --- | --- | --- |
| What it is | `feature.json`: id, title, description, on or off | |
| How it is offered | Its choice on the screen, such as "Zip code" | The "Search by" control |
| What people type | Its rule in Zod (`input.ts`) and `input.schema.json` | |
| Where the value lives | Its query parameter and state field, such as `zip` | |
| How the weather is found | Its question to the backend, such as `?zip=75201` | The backend client and its cache |
| Wording | Its heading, notices and messages | |
| The screen | | `screens/weather.home.json` and its state schema |
| The report | | Temperatures, forecast, hourly chart |

If one feature's screen needs to look different later, say a map for zip codes, give it its own
screen file then. A layout is data, so the split is a small change in review.

## The files

```
modules/weather/
├─ module.json                         Lists the features: "features": ["by-city", "by-zip", "by-airport", "by-coords"]
├─ screens/weather.home.json           The shared layout
├─ schemas/weather.home.state.schema.json   Generated: the data the layout may read
├─ features/
│  ├─ feature.ts                       What a feature must provide (WeatherFeature)
│  ├─ index.ts                         Loads the features; picks one for a request
│  ├─ by-city/
│  │  ├─ feature.json                  Checked by FeatureManifest in sdui-contract
│  │  ├─ input.ts                      The City rule, heading and notices
│  │  └─ input.schema.json             Generated from the City rule
│  ├─ by-zip/                          The same files, for 5-digit US zip codes
│  ├─ by-airport/                      3-letter airport codes, asked as ?airport=DFW
│  └─ by-coords/                       "32.78, -96.80", asked as ?lat=32.78&lon=-96.8
└─ bff/
   ├─ state.ts                         The screen's state in Zod; one form field per feature
   ├─ screen-data.ts                   Builds the state with the chosen feature
   ├─ resolvers.ts                     findWeather, changeUnits, refreshWeather
   └─ features.test.ts                 The checks below
```

`feature.json` for the zip code feature:

```json
{
  "id": "weather-by-zip",
  "title": "Weather by zip code",
  "description": "Shows the weather for a US zip code, such as 75201.",
  "enabled": true,
  "screen": "weather.home",
  "choice": { "value": "zip", "label": "Zip code" },
  "input": { "param": "zip", "label": "Zip code", "schema": "input.schema.json" },
  "actions": ["findWeather", "changeUnits", "refreshWeather"]
}
```

## How a search runs

1. The page offers the enabled features as choices, from `/search/options` in the state. With only
   one feature on, the control is hidden.
2. Choosing one shows its input box and hides the others. Nothing is sent yet: both boxes are in
   the layout, each shown when `/search/by` equals its choice.
3. "Show weather" calls `findWeather` with `by` (the choice) and every feature's field. The BFF
   picks the feature by `by`, checks the value with that feature's rule only, and asks the backend
   its question.
4. The reply is the whole screen with the feature's heading, such as "Dallas, Texas (75201)". The
   address becomes `/weather?by=zip&zip=75201&units=F`, so a reload or a shared link opens the same
   search. Links from before features (`?city=Austin`) still open the city search.

## One search, every weather page

Search happens on the weather page only. The other weather pages (Weather alerts, 3-day outlook,
Station readings) show the place it found:

- They read the place exactly as the weather page does (`lookUpPlace` in
  `modules/weather/bff/screen-data.ts`): any of the four searches, checked by its own rule, and
  headed the same way, such as "DFW · Dallas, Texas". Each page's params name the place.
- The place travels in the address, as `?by=airport&airport=DFW&units=F`. The website's menu
  keeps the current query on links within the same section (`/weather/...`), and the phone app's
  tabs keep the current screen's params, so moving between weather pages keeps the place. A
  shared link opens the same place. Nothing is stored on the server.
- With no place in the address, a page shows the first search's default (Dallas).

## Every backend field, bindable from the studio

Each weather loader also hands the BFF the backend's whole answer, raw, as `report`. The BFF puts
it in the screen's state at `/report`, so a layout can bind any field, such as
`{ "$state": "/report/days/1/sunHours" }`, with no code change.

- An app gets only the `/report` fields its layout binds (`keepOnly` in the contract). The check
  runs after elements the person may not have are removed, so an expert-only element's data never
  reaches anyone else. A layout that binds none gets no `/report`.
- The studio preview gets the whole report, so the Data panel lists every field.
- `/report` values are raw: numbers as the backend sends them, in both units (`tempF`, `tempC`).
  For text ready to show in the chosen units, use the other fields, such as `/weather/temperature`.

## Older published layouts

A new feature reaches the layout file first; the registry keeps the version that is live until
someone publishes the new one, and an app may be served an even older one. So the BFF offers a
search only when **the layout it is filling has an input box for it** (bound to `/form/<param>`),
as well as its flag being on. The loader is given the layout it fills (`ScreenData`'s third
argument) to check this.

On a layout from before airport and lat/lon, the page offers City and Zip code only, and a link or
button asking for airport gets the city search, rather than a choice with nowhere to type. Publish
the new version in the studio and the other two appear. A layout with no feature boxes at all,
from before features, is not judged by this.

## Checks in CI

`modules/weather/bff/features.test.ts` fails when:

- a generated schema file is missing or out of date. Run `npm run schemas:update` after changing a
  feature's rule or the screen's state;
- the layout reads or writes a state path that `weather.home.state.schema.json` does not define,
  or its starting state does not fit the schema;
- `module.json` and the feature folders disagree, two features share an id, choice or input, a
  feature names a screen other than the layout, has no input box bound to its field, or names an
  action the apps do not have.

The screen file is also checked against the component contract and each supported renderer
version, as every layout is.

## Turn a feature off

Open the flag service's page, http://localhost:4400, and sign in with your name and
`FLAGS_ADMIN_TOKEN` (`local-only-flags-admin-token` locally). Set the feature's flag to **Off**. The
apps stop offering it on their next request: its choice disappears, its input is refused, and with one feature left the "Search by"
control is hidden. A link to it, such as `?by=zip&zip=75201`, opens the first feature that is on.
With every feature off, the page says "Searching is turned off". **App default** removes the flag,
so the feature is what its `feature.json` says again. No deploy, no restart, no layout change.

Without a flag service, `"enabled"` in `feature.json` decides, and changing it needs a rebuild and
a restart of the BFF.

The tests follow the switch. The unit tests turn every feature on, so a feature that is off is
still tested, and they check that a feature's flag wins over its `feature.json`. The browser tests
turn a search off on the flag service's page and check the website no longer offers it.

## Feature flags

Built as the plan below described: **OpenFeature** in the BFF, and a **flag service** of our own,
a separate service that speaks OpenFeature's open remote evaluation protocol (**OFREP**). The BFF
only reads flags; people change them on the flag service's own page. Nothing else links to it.

```
a person ─▶ flag service page, http://localhost:4400 (name + FLAGS_ADMIN_TOKEN) ─▶ the flag, with who and when
website / phone ─▶ BFF: offeredFor(ctx) ─▶ ctx.flag(key, default) ─▶ OpenFeature ─▶ OFREP provider
                                                                    ─▶ flag service /ofrep/v1/evaluate/flags/{key}
```

| Part | Where | What it does |
| --- | --- | --- |
| Flag service | `apps/flags`, port 4400 | OFREP: `POST /ofrep/v1/evaluate/flags/{key}` answers a flag's value, or `FLAG_NOT_FOUND` for one never set. Its own page at `/` lists the flags in `apps/flags/flags.json`, grouped by their `group` (searches, pages), and any other flag that was set, with a three-way switch for each (**On**, **App default**, **Off**) and the recent changes. Plain HTML forms, behind the browser's sign-in box: any name (kept in the change log) and `FLAGS_ADMIN_TOKEN`. The same as JSON at `/admin`, for scripts. Flags are kept in a JSON file (`FLAGS_FILE`; a volume in Docker) |
| OpenFeature in the BFF | `apps/bff/src/flags.ts` | The OpenFeature server SDK with the OFREP provider, pointed at `FLAGS_URL`. Each request gets `ctx.flag(key, fallback)`: each key is asked once per request, so a screen and its button presses agree |
| The features | `modules/weather/features/index.ts` | `offeredFor(ctx)` asks each feature's flag, keyed by the feature's id (`weather-by-zip`), with its `feature.json` `enabled` as the fallback |

**The fallback is always the feature's `feature.json`.** A flag never set, a flag service that is
not running (`FLAGS_URL` unset), or one that does not answer all give the default, so the apps
keep working. The evaluation context sent with each request is the session id (as the targeting
key), persona, tenant, role and platform, never a token: it is ready for targeting rules, which the
service does not have yet; a flag is on or off for everyone.

Because the BFF only knows OpenFeature, the flag service can be swapped for flagd, LaunchDarkly,
AWS AppConfig or another provider by changing the provider in `flags.ts`; the features do not
change.

### Pages behind a flag

A whole page can be shown or hidden by a flag too. Its route in `module.json` names the flag and
the answer when it is not set:

```json
{ "path": "/weather/about", "title": "About", "screen": "weather.about", "widgets": [],
  "flag": { "key": "weather-page-about", "default": false } }
```

When the flag is off for a request, the BFF leaves the page out of the `pages` list (so no menu,
start page or phone tab shows it) and answers its screen with `NOT_FOUND` (so its address shows
"There is no such page"). The weather module has three:

| Page | Flag | When not set |
| --- | --- | --- |
| Weather alerts, `/weather/alerts` | `weather-page-alerts` | Shown. Warnings made from the forecast: thunder, heavy rain, snow, frost, strong gusts and heat, the most pressing three |
| 3-day outlook, `/weather/outlook` | `weather-page-outlook` | Shown. Each day's sunshine, average temperature, snow and moon |
| About, `/weather/about` | `weather-page-about` | Hidden, until someone turns it on. A static page |

All three were made with `npm run page:new` (the first two with `--source`, About with
`--static`), then given a `flag` in `module.json` and a line in `apps/flags/flags.json`, so the
flag service's page lists them. When the BFF cannot be reached, the website and the phone app fall
back to the modules' own pages, leaving out any whose flag is off by default.

### Open questions about flags

1. Is there a company feature flag service already, and is it approved for this project? If so,
   this service is a stand-in, as `apps/core-stub` is for the weather backend.
2. What may a flag target: tenant, role, platform, app version, renderer version, a share of
   visits? Which of these may be sent to an outside service?
3. Who may change a flag in each environment, and does a change in production need a second
   person, as publishing a screen does?
4. Are flags only for features, or also for rolling out screen versions to a share of visits?
5. When the flag service cannot be reached: the default in `feature.json` (as now), or the last
   known value?
6. How long may a phone keep a screen offline after a feature is turned off?
7. How are old flags removed once a feature is on for everyone?

## Add a feature

Weather by airport code was added this way:

1. Copy `features/by-zip` to `features/by-airport`. In `feature.json`, give it a new id, choice
   value, label and `input.param` (`airport`).
2. In `input.ts`, write its rule in Zod, its backend question (`place`), heading and notices. Add it
   to `features/index.ts` and to `"features"` in `module.json`.
3. Let the backend answer it: add the parameter to `contracts/openapi/weather-core.yaml`, run
   `npm run clients:generate`, and handle it in `apps/core-stub`. Add it to `Place` in
   `features/feature.ts`.
4. Add an `airport` argument to `findWeather`, `changeUnits` and `refreshWeather` in
   `bff/schema.ts` and `web/mutations.ts`, then run `npm run schema:update`. Adding an argument is
   not a breaking change.
5. In the layout, add an input box bound to `/form/airport`, shown when `/search/by` equals
   `airport`, and add `"airport": { "$state": "/form/airport" }` to the buttons' variables. The
   form and query fields come from the features, so `state.ts` needs no change.
6. Run `npm run schemas:update`, then `npm run check`. The feature tests say what is missing.
7. Publish the new layout version in the studio. Until then, apps keep the live one.
8. Its flag's key is the feature's id, such as `weather-by-airport`. Add it to
   `apps/flags/flags.json` with a title, so the flag service's page lists it. Until someone sets
   it, the feature is what its `feature.json` says.

## The "Search by" control

The control is a new component, `Choice`: radio buttons in a fieldset on the web, a radio group on
phones. It came in renderer version 1.2.0. In `weather.home` it has a fallback, the line "Search
by city name.", so an older app gets the same layout with that line in its place and searches by
city. The mutations still accept the arguments older layouts send (`changeCity`, and
`changeUnits` with only a city), so a published older version keeps working too.

When the screen file changes in a registry that already has the screen (such as the Docker one),
it arrives as a draft. Publish it in the studio to make the choice appear in the apps.
