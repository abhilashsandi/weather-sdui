---
name: add-sdui-component
description: Adds a new server-driven UI component end to end, covering the Zod contract, renderer version, web and React Native components, styles, tests and the generated JSON Schema. Use when asked to add a component, widget or element type that screens can use (for example "add a Badge component"), or to add a prop to an existing one.
---

# Add an SDUI component

A component exists in three places that must agree: the contract (`packages/sdui-contract`), the web kit (`packages/ui-web`) and the native kit (`packages/ui-native`). TypeScript fails until all three have it. Older apps must keep working, so the renderer version moves with every addition.

For a **new prop** on an existing component, skip to "Adding a prop".

## Steps

1. **Check that it's needed.** Read `docs/decision-trees.md`: can an existing component, or a composition of Stack, Grid and Text, do the job? Prefer composition. Don't add boolean-prop variants; follow `vercel-composition-patterns`.
2. **Write the contract.** Create `packages/sdui-contract/src/components/<kebab-name>.ts` with `defineComponent`:
   - a `description` of one sentence. Gemini reads it in the studio, so make it exact.
   - `props` as a `z.strictObject`. Use `Words` and `Fixed` from `fields.ts` for text, and `StateRef`/`BindStateRef` from `state.ts` for values read from or written to state. Every prop has `.describe()`.
   - `since`: the next renderer version.

   Add it to `components` in `components/index.ts`, and its example to `src/studio/examples.ts`: props valid as they are, the optional ones included. The studio's "Add a component" inserts it, and a test checks it.
3. **Raise the version.** In `src/renderer.ts`, raise `RENDERER_VERSION` (minor version for an addition) and append it to `SUPPORTED_RENDERERS`.
4. **Write the web component.** Create `packages/ui-web/src/components/<Name>.tsx`, typed `CatalogComponent<'<Name>'>`, reading props through `resolved(props)`. Add it to `components/index.ts`. Use semantic HTML and visible focus. A component that shows data gets the `ui-data` class so skeletons cover it (`docs/rendering.md`).
5. **Write the web styles.** Add a `.ui-<name>` block in `packages/ui-web/src/styles.css`, using only `var(--token)` values from `packages/design-tokens/src/tokens.css`.
6. **Write the native component.** Create `packages/ui-native/src/components/<Name>.tsx` with `View`/`Text`, styles from `../theme` and design-token values, and accessibility props (`accessibilityRole`, `accessibilityLabel`). Add it to that `components/index.ts`. Follow `vercel-react-native-skills`.
7. **Add tests.**
   - Web and native: one case each in `ScreenRenderer.test.tsx`.
   - Contract: a case in `contract.test.ts` that a bad prop is refused.
8. **Regenerate the schemas.** Run `npm run schemas:update`, then `npm run check`.
9. **Give layouts a fallback.** A layout that uses the component needs a `fallback` that older renderers can draw. See the `change-screen-layout` skill.
10. **Update the docs.** Add the component to the components list in `docs/architecture.md` if one is there, and update the screenshots if a screen's look changed.

## Adding a prop

- **New prop:** make it optional with a default that looks right when it's missing. Add `propsSince: { <prop>: '<next version>' }` and raise `RENDERER_VERSION` as in step 3.
- **Changed meaning, or a removed prop:** stop. That needs a new component (such as `ChartV2`), and the old one stays until no supported app uses it.

## Done when

- `npm run check` passes.
- `npm run schemas:update` leaves no diff.
- The new type appears in `contracts/screen/screen.schema.json`.
- Both renderer tests draw it.
