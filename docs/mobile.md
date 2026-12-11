# The mobile app

`apps/mobile` is an Expo (React Native) app that draws the **same server-driven screens** as the
website. The BFF, the stored layouts, the contract and the actions are shared; only the
components are different: React Native views instead of HTML.

![Mobile and web](diagrams/mobile.png)

## What is shared, and what is not

| Part | Website | Mobile app |
| --- | --- | --- |
| Screen JSON | `screen(id, ctx)` from the BFF | The same query, the same JSON |
| Catalog and checks | `packages/sdui-contract` | The same package |
| Before drawing, and actions | `packages/sdui-renderer-core` | The same package |
| Renderer | `@json-render/react` | `@json-render/react-native`, same API |
| Components | `packages/ui-web`: HTML and CSS | `packages/ui-native`: React Native views, one file per component |
| Token values | `tokens.css` | `design-tokens/src/values.ts`; a test keeps the two equal |
| Chart | SVG in the page | `react-native-svg`, narrower so labels stay readable on a phone |
| Module code | `modules/weather/web` | `modules/weather/mobile`: the manifest and the same mutation documents |
| How it reaches the BFF | Through the website's `/api/graphql` | Directly, at `EXPO_PUBLIC_BFF_URL` |
| What it tells the BFF | `platform: "web"` | `platform: "ios"` or `"android"` (`"web"` in the browser preview), the renderer version, the app version |

Adding a component therefore means one more file in `ui-native/src/components/`, next to the web
one. TypeScript fails if a catalog type has no native component, and a unit test checks that both
registries cover the same types.

## Folders

```
apps/mobile/
├─ index.ts                The entry: registers the app with Expo
├─ app.json                Expo settings: name, ids, web output
├─ metro.config.js         Metro (the React Native bundler) for the pnpm workspace
├─ scripts/export-web.mjs  Builds the browser version with a BFF address baked in
└─ src/
   ├─ App.tsx              The frame: header, pull to refresh, loading and error states, toasts
   ├─ bff.ts               The screen query and mutations, sent to the BFF
   ├─ config.ts            The BFF address and what the app tells the BFF about itself
   └─ modules.ts           The modules in this app: the only place a module is named
packages/ui-native/
├─ src/components/*.tsx    One React Native component per catalog type
├─ src/registry.tsx        defineRegistry from @json-render/react-native
├─ src/ScreenRenderer.tsx  The same steps as the web renderer: sanitize, handlers, state store
└─ src/theme.ts            Shared styles from the design tokens
modules/weather/mobile/
└─ index.ts                The module for the mobile app: manifest and mutation documents
```

`ui-native` is used as TypeScript source: Metro compiles it for the app, so it has no build step.

## Run it

Start the BFF and the weather backend first (`npm start`, or Docker). Then:

```
npm run start:mobile
```

Expo prints a QR code and a menu:

- **w** opens it in a browser, through react-native-web. The BFF allows this page's address
  (`CORS_ORIGINS=http://localhost:8081`, set in `.env.example` and in Docker).
- **a** opens it in an Android emulator, if Android Studio is installed. The emulator reaches
  this computer at `10.0.2.2`, which the app uses by default on Android.
- **i** opens it in the iOS simulator, on a Mac with Xcode.
- **A real phone:** install Expo Go (a version for Expo SDK 58), and scan the QR code. The phone
  must reach the BFF over the network:
  1. Start the BFF with Node, listening on the network: `HOST=0.0.0.0 npm run start:bff`. In
     Docker, the BFF's port is open to this computer only.
  2. Set `EXPO_PUBLIC_BFF_URL=http://<this computer's address>:4200` in `.env`, then restart
     `npm run start:mobile`.
  3. Allow port 4200 through this computer's firewall if it asks.

`npm run mobile:web:build` builds the browser version into `apps/mobile/dist-web`.

## How a screen gets to the phone

1. The app starts on the first route in its modules' `module.json` files: `/weather`, screen
   `weather.home`.
2. It posts the screen query to the BFF's `/graphql`, with
   `ctx: { platform, rendererVersion, appVersion }`, and the same values as `x-sdui-*` headers.
3. The BFF picks the newest published layout this renderer can draw, merges in the weather, and
   answers with the screen JSON: the same as the website gets.
4. `ScreenRenderer` leaves out anything this app cannot draw, then json-render's React Native
   renderer draws the components from `ui-native`.
5. A button runs the shared action handlers. `callMutation` posts the module's mutation document to
   the BFF, and the reply's screen updates the current one in place. Pull down to load the screen again.
   Skeletons cover the data while either is on its way ([rendering.md](rendering.md)).

## Tests

- `packages/ui-native`: unit tests draw the native components in jsdom through react-native-web,
  so they run with the other unit tests and need no phone.
- `e2e/tests/mobile.spec.ts`: Playwright opens the browser version in a phone-sized window, against
  the test BFF: change the city, switch units, open the hourly table, an unknown city, and skeletons during a slow reply.
  `npm run e2e` builds that version first (`apps/mobile/dist-e2e`, pointed at the test BFF).

## Limits

- Tested in the browser version and in unit tests only. It has not been run on an iOS or Android
  device or emulator in this repo.
- No deep links, no offline copy of the last screen, and no push notifications.
- The app has one page per route and no back stack: `navigate` switches to another route from
  the modules, or shows a message when there is none.
- Expo Go only runs apps made for its own SDK version. A different SDK needs a development build
  (`npx expo run:android` or `run:ios`).
