---
name: change-screen-layout
description: Changes a server-driven screen layout (a json-render spec in modules/*/screens/*.json) and checks it against the contract and every supported renderer version, including fallbacks for older apps. Use when asked to rearrange, add or remove parts of a screen, change text or bindings in a layout, or give an element a fallback.
---

# Change a screen layout

A layout is a json-render spec: `root`, plus `elements` keyed by id, each with `type`, `props`, optional `children`, `visible`, `on` (actions) and `fallback`. Data comes from `state` with `{ "$state": "/path" }`, and inputs write to state with `{ "$bindState": "/path" }`. The BFF merges live data into `state`, so a layout holds no weather.

## In this repo (a starting layout)

1. Edit `modules/<module>/screens/<screen>.json`. Use only component types and props from `packages/sdui-contract/src/components/` (`json-render-core` explains the spec format).
2. Bind only to state paths that exist in `modules/<module>/schemas/<screen>.state.schema.json`. A new path means changing `bff/state.ts` and running `npm run schemas:update`.
3. **Fallbacks.** An element using a component or prop newer than the oldest supported renderer (`SUPPORTED_RENDERERS` in `renderer.ts`) gets a `fallback`. That is another component with its own props, which an older renderer can draw, at most 3 deep. It replaces only the component; `visible`, actions and children stay.
4. **Check it.** Run `npx nx run @weather-sdui/bff:test`, which covers the contract, JSON Schema and renderer versions. If the files test snapshot of "which renderers draw it" changes, confirm that the change is intended before updating it.
5. **Ship it.** A registry that already has the screen gets the file as a draft: publish it in the studio. Don't edit published versions.

## Through the running studio or registry

- Save a draft with the studio or the admin GraphQL `saveDraft`, look at the preview and the diff, then publish.
- To undo, roll back to an earlier version; never edit history.

## Check before saving

- Every `visible` condition still lets the screen make sense when data is missing (`/status` other than `ok`).
- Text is plain and short, and headings are in order.
- Every action button has a label that says what happens.
- The renderer compatibility result is what you expected. Use the `renderer-compat-check` skill against a running BFF.
