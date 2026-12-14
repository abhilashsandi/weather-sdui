---
name: add-feature
description: Adds a feature to a business module, such as a new way to search for weather (by airport code, by coordinates). It covers the feature folder, input rule, backend contract, GraphQL arguments, layout and generated schemas. Use when asked to add a search mode, input type or other module feature, or to turn one on or off.
---

# Add a module feature

A feature is a folder under `modules/<module>/features/` that owns one input rule and the choice that picks it. It shares the screen layout and actions with the other features. The full worked example is in `docs/features.md` ("Add a feature"), and the steps below follow it.

1. **Copy a feature.** Copy `features/by-zip` to `features/by-<name>`. In `feature.json`, set a new `id`, `title`, `description`, `choice.value`, `choice.label` and `input.param`.
2. **Write the input rule.** In `input.ts`, write the rule in Zod, plus the backend question (`place`), the heading and the notices. Register the feature in `features/index.ts` and in `"features"` in `module.json`.
3. **Teach the backend.**
   1. Add the parameter to `contracts/openapi/weather-core.yaml`.
   2. Run `npm run clients:generate`.
   3. Handle it in `apps/core-stub`.
   4. Add it to `Place` in `features/feature.ts`.

   If the backend calls an outside service, test against the real reply shape. Bare values can mean something else upstream: wttr.in reads a bare 5-digit number as a place anywhere in the world.
4. **Add the GraphQL arguments.** Add an optional argument to `findWeather`, `changeUnits` and `refreshWeather` in `bff/schema.ts` and `web/mutations.ts`, then run `npm run schema:update`. Optional arguments don't break clients.
5. **Update the layout.** In `screens/<screen>.json`:
   - add an input bound to `/form/<param>`, shown when `/search/by` equals `<value>`;
   - add the param to the buttons' variables.

   `state.ts` needs no change.
6. **Run the checks.** Run `npm run schemas:update`, then `npm run check`; `features.test.ts` lists anything missing. Add a browser test in `e2e/tests/weather.spec.ts`, and teach `e2e/fake-wttr.mjs` the new input.
7. **Name its flag.** Add the feature's id to `apps/flags/flags.json` with a title, so the flag service's page lists it. Until someone sets the flag, the feature is what its `feature.json` says.
8. **Ship.** The new layout arrives in the registry as a draft. Publish it in the studio; until then apps keep the live version. Turn the feature on or off on the flag service's page (http://localhost:4400).

**To turn a feature off,** set `"enabled": false` in its `feature.json`. That needs a rebuild and restart. Mutations keep accepting the old arguments.
