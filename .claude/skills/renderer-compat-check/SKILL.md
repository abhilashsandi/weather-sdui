---
name: renderer-compat-check
description: Asks a running BFF which screen version and components each supported renderer version gets, to prove that older apps still receive a layout they can draw. Use after publishing or changing a layout, adding a component, or raising RENDERER_VERSION, or when asked what an old app sees.
---

# Renderer compatibility check

Run the script against a running BFF (`npm start` or `npm run docker:up`):

```bash
node .claude/skills/renderer-compat-check/scripts/check.mjs [screenId] [bffUrl]
```

- **Defaults:** screen `weather.home`, BFF `http://localhost:4200`.
- **Versions:** it reads `SUPPORTED_RENDERERS` from `packages/sdui-contract/src/renderer.ts`.
- **For each version, it prints:** the layout version served, `minRenderer`, and any element whose type the renderer can't draw.
- **Exit code:** 1 when a supported renderer gets a component newer than itself (a missing fallback or a bad publish).

How to read the result:

- An older renderer getting an older layout version is fine. It means the newest layout has no fallback for something.
- A renderer getting nothing means it is too old for every published version, and the app should ask the person to update.
- After a deliberate change, record the result in the pull request.
