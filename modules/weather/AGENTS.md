# modules/weather

One business area: weather by city, by US zip code, by airport code and by latitude and longitude. Each search is a feature with a flag in the flag service (docs/features.md). It owns its GraphQL types and resolvers (`bff/`), screen data (`bff/screen-data.ts`), features (`features/`), layout (`screens/weather.home.json`), and web and mobile entries.

- **Imports:** packages only. Never import an app or another module.
- **Features:**
  - Each feature has a folder with `feature.json`, an `input.ts` Zod rule, and a generated `input.schema.json`.
  - Add one with the `add-feature` skill, or follow `docs/features.md`.
  - Turning a feature off is `"enabled": false` plus a rebuild.
- **The layout file seeds the registry.** It is loaded once; a changed file arrives as a draft to publish in the studio. Check it against the contract, the JSON Schema and every supported renderer with `npx nx run @weather-sdui/bff:test` (`apps/bff/src/screens/files.test.ts`), plus `npx nx run @weather-sdui/weather:test` for its state paths.
- **A new page with data of its own:** `npm run page:new -- <name> --module weather` (docs/pages.md). Add `--source` for data the module already loads, `--endpoint /v1/<name>` for a new backend endpoint (contract, client, source method, stub), or `--static` for no data. A page that only shows data a loader here already loads is made in the studio instead.
- **Weather goes through `WeatherSource`** (`bff/source.ts`), so a router can replace the backend client later.
- **Generated files:** `schemas/` and each `input.schema.json`. After a state or input change, run `npm run schemas:update`.
- **Tests:** `bff/weather.test.ts` covers resolvers and data, and `bff/features.test.ts` covers the feature rules and generated files.
