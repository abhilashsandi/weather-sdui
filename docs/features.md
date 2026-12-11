# Features

A feature is one thing a person can do, defined in its own folder so it can be changed or turned
off without touching the others. The weather module has two: **weather by city** and **weather
by zip code**. Both appear on the same page, `/weather`, as the choices of a "Search by" control.

## What a feature owns, and what it shares

The two features draw almost the same screen, so they share one layout. Each owns only what is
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
├─ module.json                         Lists the features: "features": ["by-city", "by-zip"]
├─ screens/weather.home.json           The shared layout
├─ schemas/weather.home.state.schema.json   Generated: the data the layout may read
├─ features/
│  ├─ feature.ts                       What a feature must provide (WeatherFeature)
│  ├─ index.ts                         Loads the features; picks one for a request
│  ├─ by-city/
│  │  ├─ feature.json                  Checked by FeatureManifest in sdui-contract
│  │  ├─ input.ts                      The City rule, heading and notices
│  │  └─ input.schema.json             Generated from the City rule
│  └─ by-zip/                          The same files, for 5-digit US zip codes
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

Set `"enabled": false` in its `feature.json`, then rebuild and restart the BFF (with Docker:
`docker compose up -d --build`). Its choice disappears and its input is refused; with one feature
left, the "Search by" control is hidden. A link to it, such as `?by=zip&zip=75201`, opens the
first feature that is on. No layout change is needed.

The tests follow the switch. The unit tests turn every feature on, so a feature that is off is
still tested, and one test turns zip code off to check the fallback. The browser tests read
`feature.json`: they skip a feature that is off and check that it is hidden instead. Screenshots
show the page as the switches leave it, so after changing a switch, update them
(`npx playwright test --update-snapshots` in `e2e`) and check the pictures.

## Feature flags

`enabled` is a setting in a file, not a feature flag: changing it needs a rebuild and a restart,
and it is the same for everyone. A flag service would let a feature be turned on or off while the
apps run, for some people only, or for a share of visits.

The design is ready for one. The BFF already decides which features to offer on each request, so
`enabledFeatures()` in `features/index.ts` would ask the flag service, with `enabled` as the
default when it cannot be reached. The apps would not change: they draw the choices the screen
data gives them.

| | Today | With a flag service |
| --- | --- | --- |
| Where the switch is | `"enabled"` in `feature.json` | The flag service, by feature id, such as `weather-by-zip` |
| How a change takes effect | Rebuild and restart the BFF | Next request, no deploy |
| Who sees it | Everyone | By tenant, role, platform, app version or share of visits |
| Turning off a broken feature | A deploy | A switch, in seconds |
| Audit | Git history | The flag service's log |

The suggested shape, not built yet:

- **OpenFeature** in the BFF: an open, vendor-neutral API for feature flags (Apache 2.0, a CNCF
  project). The code asks OpenFeature, and a provider connects it to the flag service, so the
  service can change without changing feature code.
- **flagd** for local work and Docker: OpenFeature's own flag server, reading a JSON file of flags,
  with targeting and percentage rollouts.
- **A provider for production:** LaunchDarkly, AWS AppConfig, or another, plugged in at the BFF's
  start.
- **In tests:** OpenFeature's in-memory provider with fixed values.
- **One answer per request:** the BFF evaluates the flags once and passes the result on, so a
  screen and its button presses never disagree.

### Open questions about flags

1. Is there a company feature flag service already, and is it approved for this project?
2. Which provider: AWS AppConfig, LaunchDarkly, or another? When is it available in each
   environment?
3. Is OpenFeature acceptable as the API in front of it, so the provider can change later?
4. What may a flag target: tenant, role, platform, app version, renderer version, a share of
   visits? Which of these may be sent to an outside service?
5. Who may change a flag in each environment, and does a change in production need a second
   person, as publishing a screen does?
6. Are flags only for features, or also for rolling out screen versions to a share of visits?
7. What happens when the flag service cannot be reached: the default in `feature.json`, or the
   last known value?
8. How long may a phone keep a screen offline after a feature is turned off?
9. How are old flags removed once a feature is on for everyone?

## Add a feature

Say, weather by airport code:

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

## The "Search by" control

The control is a new component, `Choice`: radio buttons in a fieldset on the web, a radio group on
phones. It came in renderer version 1.2.0, so a layout that uses it needs an app with renderer
1.2.0 or newer. An older app gets the newest published version it can draw, which in a fresh
registry means none, and it is asked to update. The mutations still accept the arguments older
layouts send (`changeCity`, and `changeUnits` with only a city), so a published older version
keeps working.

When the screen file changes in a registry that already has the screen (such as the Docker one),
it arrives as a draft. Publish it in the studio to make the choice appear in the apps.
