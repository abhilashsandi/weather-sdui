# Personas: who sees which screen

People use the same app for different jobs, and want different amounts of detail. This proof of
concept has two personas:

| Persona | Who it stands for | What they get |
| --- | --- | --- |
| **Everyday** | Everyone who has not signed in | The default layout of the weather page |
| **Expert** | Someone who wants every reading | The **expert variant** of the weather page, a **Station readings** button on it, and the **Station readings** page |

The choice is made on the server. The app never says who the person is: the BFF reads it from a
signed token and decides the layout, the parts of it and the pages from that.

## Three tools, by how personas differ

| How they differ | Tool | In this repo |
| --- | --- | --- |
| A different job | A **different screen**, and menus that show it only to people allowed to open it | `weather.station`, the Station readings page, only for Expert |
| The same job, more or less detail | **One screen id, with a layout variant** | `weather.home` has a default layout and an `expert` variant |
| The same screen, a part not allowed | The part says **`requires`**, and the BFF **removes it** for everyone else | The Station readings button needs `weather.station` |

Rules that keep it safe:

1. **The persona comes from the token, on the server.** The app sends a token, never "I am an
   expert". Editing the token breaks its signature, so it counts as a guest.
2. **Removed means never sent.** A part marked `requires` is taken out, with everything under it,
   before the screen leaves the BFF. `visible` hides things for the interface only, never for access.
3. **The server checks again.** The BFF refuses the screen of any page whose route `requires` a
   permission the person lacks (`FORBIDDEN`), whatever the menu showed or the address typed. The
   station page's data loader checks `weather.station` as well.
4. **A variant has its own versions.** Publishing or rolling back the expert layout never touches
   the default one.
5. **An old app still gets a screen.** If an app is too old for every version of the variant, it
   gets the default layout instead of "update required".
6. **Few variants.** More than about three per screen usually means two jobs: make two screens.

## Folder structure

```
modules/weather/
├─ module.json                        Routes; a page with "requires" shows only to people with that permission
├─ screens/
│  ├─ weather.home.json               The default layout (everyone)
│  ├─ weather.home~expert.json        The expert variant: "variant": "expert", same screenId
│  └─ weather.station.json            The Station readings page (its own screen)
├─ schemas/
│  ├─ weather.home.state.schema.json  State for weather.home and its variants (generated)
│  └─ weather.station.state.schema.json
└─ bff/screen-data.ts                 weatherHome (all variants) and weatherStation (checks the permission)

apps/bff/src/
├─ auth/
│  ├─ personas.ts                     The personas: label, variants to try, permissions
│  └─ token.ts                        The signed token (HMAC-SHA256): issue and read
├─ http/session.ts                    Reads the token on every request; POST /auth/sign-in and /auth/sign-out
├─ screens/store.ts                   pickFor: the persona's variant first, then the default layout
└─ screens/builder.ts                 Removes parts the persona may not have, says which variant was served

packages/sdui-contract/src/screen.ts  variant, requires, registryKey, pruneForEntitlements
```

A variant is a file next to the default layout, named `<screenId>~<variant>.json`, with the same
`screenId` and a `variant` field. It shares the screen's data loader and state: only the layout
differs. Personas are listed once, in the BFF host, because they cut across modules. In production
they come from the identity provider, as roles mapped to permissions by a policy.

## Signing in

There is no real sign-in. A **demo sign-in** stands in for the identity provider:

```
App ── POST /auth/sign-in { "persona": "expert" } ──▶ BFF
                                                      │  checks the persona exists
                                                      │  signs { sid, persona, exp } with SESSION_SECRET
App ◀── { persona, label, entitlements, personas, token } + Set-Cookie: auth=<token>
```

- **Website:** the account menu at the top right: an avatar and the persona's name. It opens a
  small list of the personas (a native popover), and each is a button in a plain form that posts
  to the website's own `/api/auth/sign-in`. That route passes it to the BFF as JSON, sets the
  `auth` cookie (httpOnly, so page scripts never see the token) and sends the browser back to the
  page it was on. It needs no JavaScript, and takes a form post only from the site's own pages. The website sends the cookie on with every screen query, both
  from the server for the first page and from the browser for buttons.
- **Phone app:** the persona buttons under the title. The app posts to the BFF itself and keeps
  the token in memory, sending `Authorization: Bearer <token>`. Closing the app signs out.
- **Everyone else** is a guest: Everyday.
- The token lasts 12 hours. `SESSION_SECRET` (32 or more characters) signs it; the BFF refuses to
  start in production without one. Sign-in accepts JSON only, so another site's plain form cannot
  sign someone in as a different persona.

In production the identity provider (OIDC) signs people in and issues the token; the BFF checks its
signature in the same place (`http/session.ts`) and maps its role claim to permissions.

## What the BFF does for each screen

```
screen("weather.home") for an Expert
  1. variants to try: ["expert"]
  2. weather.home~expert: the live version, or the newest published one this app can draw
       └─ none it can draw → weather.home, the default layout
  3. data: weatherHome(params)          (the same for every variant)
  4. remove parts that need a permission the person lacks (requires)
  5. swap in fallbacks for this app's renderer
  6. answer, with variant: "expert"
```

`me { persona label entitlements personas }` tells an app who is signed in, for menus. It is for
display only: the BFF checks permissions again for every screen.

## Publishing a layout for one persona

A variant is published like any layout, and only its own pointer moves:

```
Studio: open weather.home~expert ─▶ edit, preview as Expert (and as Everyday)
   │
   ├─ Save as draft ─▶ weather.home~expert version 2, draft (nobody gets it)
   ├─ Publish ──────▶ weather.home~expert: live 1 → 2
   │                  weather.home:        live 1 (unchanged)
   │
   ├─ Next visits:  Expert   → weather.home~expert version 2
   │                           (an app too old for it: version 1; too old for every Expert version: weather.home)
   │                Everyday → weather.home version 1
   │
   └─ Roll back:    publish weather.home~expert version 1; the default layout never moved
```

Things to know:

- **A change for everyone means two layouts.** A new section for both personas goes into
  `weather.home` and `weather.home~expert`. Publish both, or the personas differ for a while.
- **A part only some people get needs no variant.** Mark it `requires` in the layout everyone
  shares; the BFF removes it for everyone else. The Station readings button is in both layouts and
  marked `requires: weather.station`.
- **A new variant starts as a file** (`screens/<screenId>~<variant>.json`) and becomes live
  version 1 when the BFF starts. The studio cannot create one yet.
- **A new persona** means a line in `apps/bff/src/auth/personas.ts`: its label, the variants to try,
  and its permissions. In production the identity provider and a policy say this instead.

## The studio

The screen list shows `weather.home~expert` as its own row, marked "expert variant", with its own
versions, publishing and rollback. The preview has an **As** choice: it shows the layout as that
persona would get it, so a part marked `requires` disappears when previewing as Everyday. A variant
opens previewed as its own persona.

## Try it

1. Open http://localhost:3200/weather. The account menu at the top right says Everyday; the call log under the page
   says "the default layout". There is no Station readings button and no menu link.
2. Open the account menu and choose **Expert**. The chart moves to the top, "Right now" becomes "All readings now", the log
   says "the expert variant", and Station readings appears as a button and in the menu.
3. Press **Station readings**: every reading, in both units.
4. Choose **Everyday** again: the page says it needs another persona.
5. In the studio (http://localhost:3300), open `weather.home~expert` and switch **As** between the
   personas.

## Tests

- `apps/bff/src/app.test.ts`, "personas": a guest, signing in, a forged or foreign token, the variant,
  removed parts, the station page refused and served, and the default layout for an app too old for
  the variant.
- `packages/sdui-contract/src/contract.test.ts`: removing parts, variant names, registry keys.
- `modules/weather/bff/features.test.ts`: both new layouts read only what their state defines.
- `e2e/tests/personas.spec.ts`: the website, the phone app and the studio.

## Not built

- A real identity provider, roles from its claims, and a policy engine for permissions.
- Tenants: every session is the `demo` tenant.
- Rollout of a variant to a share of people, or by flag.
- Shared caching: the BFF caches layouts by registry key (screen and variant); a shared cache in
  front of it would need the variant in its key, and never the person.
