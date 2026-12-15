# packages/sdui-contract

The contract between the BFF and every app: components and their Zod props, the json-render catalog, actions, the screen format, renderer versions and fallbacks. It is `scope:no-react`, so it never imports React, React Native or Next.js.

- **One component per file** in `src/components/`, made with `defineComponent`. Each has a description, Zod props and `since` (the first renderer that draws it).
- **Changing the contract is a versioned change.** Raise `RENDERER_VERSION` in `src/renderer.ts` and add the new version to `SUPPORTED_RENDERERS`.
  - **New component:** set `since`. Then use the `add-sdui-component` skill.
  - **New prop:** make it optional with a good default, and record it in `propsSince`.
  - **New allowed value of a prop** (such as a new token in a spacing or tone list): avoid it.
    Renderer versions track components and props, not values, so an older app would be sent the
    value and drop the whole element. Add a new prop or component instead.
  - **Changed meaning or a removed prop:** this needs a new component, such as `ChartV2`.
- **Generated output:** after any change, run `npm run schemas:update`. It rewrites `contracts/screen/screen.schema.json`, and the tests fail until you do.
- **Descriptions matter.** The component descriptions also go into Gemini's prompt in the studio, so keep them short and exact.
- **Studio-only code goes in `src/studio/`**, the `@weather-sdui/sdui-contract/studio` entry: example props, layout edits, form fields. Everything else here is downloaded by every visitor of the website, which has a 200 KB JavaScript budget.
- **Tests:** `src/contract.test.ts` and `src/json-schema.test.ts`, and `src/studio/studio.test.ts`.
