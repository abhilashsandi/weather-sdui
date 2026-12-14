# Decision trees

Which approach to choose when adding or changing something. Each tree starts with a question and ends
with what to do here.

## Should this be a server-driven screen?

```mermaid
flowchart TD
  A{Does it change often, or must web<br/>and mobile match?} -->|No| H[Hand-built page or widget]
  A -->|Yes| B{Can existing components<br/>draw it?}
  B -->|Yes| S[Server-driven screen]
  B -->|No| C{Would a new component be<br/>used on other screens too?}
  C -->|Yes| N[Add the component,<br/>then a server-driven screen]
  C -->|No| D{Is it very interactive:<br/>a map, drag and drop, live updates?}
  D -->|Yes| H
  D -->|No| N
```

Hand-built pages read typed GraphQL fields, such as `weather(city)`, from the same BFF.

## A new way to do something. A new feature, and where does it go?

```mermaid
flowchart TD
  A{Is it a new thing a person<br/>can do, with its own input?} -->|No| X[A change to an existing feature<br/>or to the shared screen]
  A -->|Yes| B{Does it show what an existing<br/>screen already shows?}
  B -->|Yes| C{Will it look the same<br/>for the foreseeable future?}
  C -->|Yes| S[A feature on the shared screen:<br/>a folder, a choice, an input box]
  C -->|No| O[A feature with its own screen file]
  B -->|No| M{Does it belong to this<br/>module's business area?}
  M -->|Yes| O
  M -->|No| N[A new module]
```

[features.md](features.md) shows what a feature folder holds, the steps to add one, and how to turn
one off.

## A new page. Code, or the studio?

```mermaid
flowchart TD
  A{Does the page need data<br/>the BFF does not load yet?} -->|Yes| G[npm run page:new in the module:<br/>route, loader, layout, test.<br/>Deploy the BFF]
  A -->|No data at all:<br/>help, about| T[npm run page:new --static:<br/>route and layout only.<br/>Deploy the BFF once]
  A -->|No| B{Is it the same page,<br/>laid out for one persona?}
  B -->|Yes| V[A layout variant.<br/>Publish it in the studio]
  B -->|No| S[New page in the studio,<br/>with data from an existing screen.<br/>Publish it. No deploy]
```

[pages.md](pages.md) has both ways and the checks the BFF makes.

## I need to change a screen. What has to ship?

```mermaid
flowchart TD
  A{What changes?} -->|Order, wording, adding or<br/>removing existing parts| S[Publish a layout in the studio.<br/>No release]
  A -->|Where a value comes from| B[Change the module's screen data.<br/>Deploy the BFF]
  A -->|How a component looks or works| C[Change ui-web and ui-native.<br/>Deploy the website, update the app]
  A -->|A new kind of component| D[Add it to the contract, ui-web and<br/>ui-native, and raise RENDERER_VERSION.<br/>Deploy and release, then publish]
  A -->|A new prop on a component| P[Optional, with a default and propsSince.<br/>Raise RENDERER_VERSION.<br/>Deploy and release, then publish]
  D --> E[Older apps keep the newest<br/>version they can draw]
  P --> E
```

## Which version of a screen does an app get?

```mermaid
flowchart TD
  A[An app asks for a screen,<br/>with its renderer version] --> B{Can it draw the<br/>live version?}
  B -->|Yes| L[The live version]
  B -->|No| C{Is there an older published<br/>version it can draw?}
  C -->|Yes| O[The newest of those]
  C -->|No| U[UPDATE_REQUIRED:<br/>ask the person to update]
  L --> F[Parts it is too old for<br/>become their fallbacks]
  O --> F
```

A layout counts as drawable by the oldest renderer along each element's fallback chain, so
fallbacks let older apps keep the live version.

A version that has been retired is never sent. See
[registry-and-studio.md](registry-and-studio.md#how-the-bff-picks-a-version).

## A reply arrived. What happens to the page?

```mermaid
flowchart TD
  A[A reply to a button press] --> B{Did the call work?}
  B -->|No| T[Keep the screen,<br/>toast: That did not work]
  B -->|Yes| C{Has a newer reply<br/>already been shown?}
  C -->|Yes| D[Drop it]
  C -->|No| E{Does it hold a screen?}
  E -->|No| M[Show only its message]
  E -->|Yes| F{Same screen id?}
  F -->|Yes| U[Update the values in place.<br/>Focus is kept]
  F -->|No| N[Draw the new screen<br/>from scratch]
```

## Should a skeleton show?

```mermaid
flowchart TD
  A{Is the screen already<br/>on the page?} -->|No, first load| B{Ready within 250 ms?}
  B -->|Yes| P[Send the finished page]
  B -->|No| G[General skeleton,<br/>then the page]
  A -->|Yes| C{Reply within 150 ms?}
  C -->|Yes| Q[No skeleton]
  C -->|No| D{Does the component<br/>show data?}
  D -->|Yes| S[Cover it, for at<br/>least 300 ms]
  D -->|No| K[Leave it: buttons, fields<br/>and headings stay]
```

Details: [rendering.md](rendering.md#skeletons).

## Where should this piece of state live?

```mermaid
flowchart TD
  A{What is it?} -->|Business data| B{Is the screen<br/>server-driven?}
  B -->|Yes| B1[The BFF, inside the screen]
  B -->|No| B2[A query cache, such as<br/>TanStack Query. Not used yet]
  A -->|What someone is typing| C[json-render's state,<br/>with $bindState]
  A -->|Should survive a reload<br/>or a shared link| D[The address bar,<br/>as screen params]
  A -->|A menu or toast is open| E[React useState]
  A -->|Who is signed in| F[The session, on the server]
```

There is no Redux or RTK Query here: a screen arrives with its data, so there is little left for the
browser to fetch and keep fresh. Reconsider if several hand-built pages must edit the same data.

## Where should this styling go?

```mermaid
flowchart TD
  A{What is changing?} -->|A colour, space or radius<br/>used everywhere| T[design-tokens: tokens.css and<br/>values.ts. A test keeps them equal]
  A -->|How one component looks| C[ui-web styles.css and<br/>the ui-native component]
  A -->|How one use of it looks| V{Is it a choice others<br/>would want too?}
  V -->|Yes| P[Add a prop, such as<br/>emphasis: primary]
  V -->|No| X[Use an existing prop. Layouts never<br/>hold colours, pixels or CSS classes]
```

## What tests does this change need?

| Change | Tests |
| --- | --- |
| A layout in `screens/` | None to write: every file is checked against the contract and each renderer version |
| A component | One test on the web and one on mobile. Check it with a keyboard. If it changes how a screen looks, update the screenshots |
| Anything a person sees | The axe checks in `quality.spec.ts` must still pass; add the page there if it is new |
| A new dependency in the website | The page weight check: 200 KB of JavaScript at most |
| An action, or what happens on a reply | `renderer-core.test.ts`, then a browser test |
| A GraphQL field | A resolver test. Run `npm run schema:update` |
| The backend's API | Change the OpenAPI file, run `npm run clients:generate`; the contract tests do the rest |
