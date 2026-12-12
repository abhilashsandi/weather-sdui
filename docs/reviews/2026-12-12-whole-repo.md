# Whole-repo review, 12 December 2026

This review was made with the `sdui-code-review` skill (`.claude/skills/sdui-code-review/`). It covered five areas in parallel:

- contract, renderer core and registry;
- BFF and backend stand-in;
- web and studio;
- mobile;
- security, workspace and tests.

Each area was checked against the repo's AGENTS.md rules and checklist, and against the vendor skills for that area: Vercel React, composition, web design and React Native; json-render; Apollo server, federation and schema; accessibility; performance; Sentry security review; and Nx.

The base is `main` at 6fff99e. The zip-code fix on `fix/zip-code-lookup` is not part of it, so that bug is not repeated here.

Each finding was checked at the cited line. Many were confirmed with a small script or a read-only call to the running stack. Findings marked *plausible* depend on deployment details that are not in the repo.

## Summary

| Severity | Count |
| --- | --- |
| Critical | 0 |
| High | 4 |
| Medium | 19 |
| Low | 15 |

Fix these three first:

1. **Rate limit (H2):** the limit doesn't apply to any caller without a cookie, and its memory grows on every page view.
2. **Request size and cost limits (M1, M2):** add body limits and query cost limits, so that one anonymous request can't buffer hundreds of MB or fan out to thousands of wttr.in calls.
3. **Studio safety (H1, H4, M18):** bind the studio to localhost and stop it from dropping unsaved edits.

## What was fixed

These were fixed on branch `fix/review-findings`, with tests where a test could show the bug:

- **High:** H1, H3 and H4.
- **Medium:** M3, M4, M6, M7, M9, M10, M11, M12, M13, M14, M15 and M16. M8 is partly fixed: the docs and the contract's AGENTS.md now say how a new allowed value behaves.
- **Low:** L2, L4, L10, L11, L12 and L16.

Left for later, by choice, as hardening rather than wrong behaviour:

- **Limits and memory:** H2, M1, M2 and L6.
- **Saved layouts:** state paths aren't checked on save (M5).
- **Mobile parity:** M17, L8 and L9.
- **Tests and tokens:** M18 and M19.
- **BFF details:** L1, L3, L5 and L7.
- **Studio headers and CI:** L13 and L14.

## High

| # | Where | Finding | Failure scenario | Fix | Source |
| --- | --- | --- | --- | --- | --- |
| H1 | `apps/studio/package.json:9-10`; `apps/studio/app/api/admin/route.ts:10-25` | Under `npm start` or `npm run dev` the studio listens on every network interface, and its proxy adds the admin token to every request. | Someone on the same Wi-Fi posts a `publish` or `retire` mutation to `http://<laptop>:3300/api/admin` with no `Origin` header. The origin check is skipped, so the layout changes and Gemini quota is spent. README and architecture.md say the studio listens "on this computer only", which is true only under Docker. | Add `-H 127.0.0.1` to the studio's (and web's) start and dev scripts. Refuse requests with no `Origin` or with an unknown `Host`. | checklist §Security; sentry-security-review |
| H2 | `apps/bff/src/http/rate-limit.ts:9-15`; `session.ts:14-17`; `apps/web/src/bff.ts:9-14` | The rate limit keys on a session id that is minted fresh for any request without a cookie, and the `hits` map is never pruned. | Live: three cookieless POSTs got three different sessions, so none of them can ever reach a 429. A script gets unlimited calls (and `refreshWeather` skips the cache). Server-side rendering and vitals send no cookie, so each page view adds a permanent map entry, which is a memory leak in normal use. The test only passes because it sends a fixed cookie. | Without a valid cookie, key on the client IP (or a forwarded IP from the trusted proxy). Forward the visitor's cookie from the web server. Prune expired windows or use an LRU. Add a test with no cookie. | checklist §BFF; find-bugs |
| H3 | `packages/screen-registry/src/file.ts:25-32`; `memory.ts` (state changed before `persist`) | After one failed write, the file registry's write queue stays rejected for good, while the in-memory state has already moved on. | Confirmed with a script: a single EISDIR or EPERM (for example antivirus holding the rename on Windows) makes every later save and publish fail, even after the disk recovers. Memory serves versions that a restart then loses. This is the default store under `npm start`. | Use `queue = queue.catch(() => {}).then(write)` and return that write's own promise. Change memory only after the write succeeds, or roll it back on failure. | checklist §Screen registry |
| H4 | `apps/studio/src/editor/ScreenEditor.tsx:131-142` | `propose()` keeps the text from before the call and replaces the whole editor when Gemini answers, which can take up to 120 s. The editor stays editable meanwhile. | Edits typed while Gemini works are overwritten. Undo only restores the text from before the click, so those edits are lost. | Make the editor read-only while asking. Or, if the text changed, show the proposal in the diff with a "Replace my edits" choice. | checklist (unsaved work loss); vercel-react-best-practices |

## Medium

| # | Where | Finding | Fix | Source |
| --- | --- | --- | --- | --- |
| M1 | `apps/bff/src/http/graphql.ts:15`; `vitals.ts:28`; both Next.js proxies; `sdui-contract/src/screen.ts:71-76,143-164` | There is no body size limit anywhere, and layouts have no cap on size or element count. Live: an anonymous 20 MB POST to `/graphql` was answered. A layout with 2,000 nested fallbacks makes `safeParse` throw `RangeError` (stack overflow), not `INVALID`. Big layouts also go whole to Gemini. | Add `hono/body-limit`: about 2 KB on `/vitals`, 64 KB on `/graphql` and 256 KB on `/admin/*`. Check `Content-Length` in the proxies. Pre-check fallback depth without recursion. Cap the element count and byte size in `checkTemplate`. | checklist §Security |
| M2 | `apps/bff/src/graphql/limits.ts`; `app.ts:58`; `modules/weather/bff/source.ts:48-75` | Only query depth is limited. One request with thousands of aliased `weather(...)` fields makes that many backend and wttr.in calls. The weather cache Map never evicts. | Add a validation rule for aliases or cost (for example 20 root fields). Use a bounded LRU cache. | apollo-server; checklist §BFF |
| M3 | `nx.json:2-6,33-38` | Test inputs leave out `contracts/**`, although five tests read files there. `nx show projects --affected --files=contracts/openapi/weather-core.yaml` returns `[]`, so a breaking contract change passes CI with no tests run. | Add `{workspaceRoot}/contracts/**/*` and `scripts/**/*` to the test inputs, or make `contracts` a project. | nx-workspace; checklist §Tests |
| M4 | `.gitignore`; `.dockerignore:7-9`; `Dockerfile:7`; `.env.example:6-9` | `*_key*` and `*.pem` are ignored by neither file. `.dockerignore` patterns match only the root, so `apps/studio/.env.local` would be copied into the image. | Add `*_key*` and `*.pem` to both files. Use `**/.env*` in `.dockerignore`. | checklist §Security |
| M5 | `packages/screen-registry/src/check.ts:151-163` | Saving doesn't check that `$state` and `$bindState` paths exist in the screen's state schema; only a test checks the file in the repo. A typo from a studio or Gemini edit gets published and draws nothing. | Check state paths in the admin save and preview, using the module's state schema. | checklist §Contract |
| M6 | `dynamo.ts:306-310` vs `memory.ts:124-129`; CI | `seed` behaves differently: memory skips a screen it already has, while DynamoDB validates first and throws, which stops the BFF at startup. CI never runs the shared tests against DynamoDB. | Make DynamoDB check META first. Run the registry suite against DynamoDB Local in CI. | checklist §Screen registry |
| M7 | `packages/screen-registry/src/seed.ts:33-40` | `seedFromFiles` doesn't handle `CONFLICT`. Two BFF copies starting together after a screen change means the loser stops at startup. | Catch `CONFLICT`, read again, and skip if the hash is now present. | checklist §Screen registry |
| M8 | `sdui-renderer-core/src/sanitize.ts:63-68`; `sdui-contract/src/renderer.ts:61-71` | Versioning tracks components and props but not new allowed values (token enums). An old app gets `gap: "xl"`, and sanitize drops the element with its whole subtree: a blank page with `minRenderer` 1.0.0. The docs say only the invalid prop is dropped (architecture.md:66-68). | Add `since` per value, or drop only the invalid optional prop (with `prop_ignored`). Write the rule in the contract's AGENTS.md and fix the doc. | AGENTS.md "Old apps must keep working" |
| M9 | `apps/studio/src/admin.ts:92-93` | `when()` formats dates without `timeZone`, so the server (UTC) and the browser disagree. This causes React error #418 on studio load. | Pass a fixed `timeZone`, or render the times after mount. | vercel-react-best-practices |
| M10 | `apps/web/app/error.tsx:3,8` | "Try again" calls `reset`, which doesn't fetch the server component again. After the BFF recovers, the error stays until a full reload. | Use `router.refresh()` together with `reset()`, inside `startTransition`. | Next.js docs (via Context7) |
| M11 | `apps/studio/src/editor/VersionsTable.tsx:59-67` | After Publish, Roll back or Retire, the focused button is removed and focus drops to `<body>`. | Move focus to the row's "Open version" button or to the status line. | accessibility (WCAG 2.4.3) |
| M12 | `apps/studio/app/globals.css:3,8` | The focus ring `#981938` on the dark header has about 1.9:1 contrast, below the 3:1 required. | Use a light, token-based ring in the header. | accessibility (WCAG 1.4.11) |
| M13 | `packages/ui-web/src/components/ForecastCard.tsx:16-17` | `aria-label` on a plain `<span>` is ignored, so screen readers never hear "High" or "Low". axe only marks it for review, so the e2e tests pass. | Use visually hidden text inside the span, or a `<dl>`. | accessibility (WCAG 1.3.1) |
| M14 | `apps/studio/src/editor/ScreenEditor.tsx:102,166-170` | Unsaved edits are dropped with no warning when opening another version or leaving the page. Text typed during a save is overwritten when the save finishes. | Confirm before discarding unsaved edits. After a save, reset the text only if it still matches what was sent. Add a `beforeunload` guard. | checklist (unsaved work loss) |
| M15 | `apps/mobile/src/App.tsx:33-46,58-64` | `open()` has no ordering guard, so a slow refresh reply can replace a newer screen (Dallas comes back over Austin). | Add a sequence ref or an AbortController per call. | vercel-react-native-skills |
| M16 | `apps/mobile/src/App.tsx:112,134`; `ui-native/src/components/Alert.tsx:12` | `role="status"` and `role="alert"` are not announced on iOS or Android, so toasts and alerts are silent with VoiceOver and TalkBack. The e2e tests pass because they run on react-native-web. | Use `accessibilityLiveRegion` on Android and `AccessibilityInfo.announceForAccessibility` on iOS. | accessibility; parity |
| M17 | `packages/ui-native/src/components/Grid.tsx:12-14` | Grid wraps every child in a cell, even a hidden one, which leaves holes the web doesn't have. | Don't wrap children; let each child's root apply the cell style. Add a test with a hidden child. | parity; json-render-react-native |
| M18 | `apps/studio/app/api/admin/route.ts`; `vitest.config.ts:7` | The admin proxy's origin and content-type checks, its only CSRF defence, have no tests. Web and studio have no unit tests at all. | Add route tests: wrong origin gives 403, non-JSON gives 415, no token gives 500. | checklist §Tests |
| M19 | `packages/ui-web/src/styles.css:20,23,76,84`; `apps/web/app/globals.css:2,9`; `apps/studio/app/globals.css` | Colours are hard-coded rather than taken from design tokens, so a theme change misses them and mobile can't match them. | Add tokens (on-accent, focus, success, danger and info tints) and use them. | AGENTS.md (tokens only) |

## Low

| # | Where | Finding | Fix |
| --- | --- | --- | --- |
| L1 | `modules/weather/bff/resolvers.ts:61` | Federation `City` references resolve to null names (confirmed live). | Mark it `resolvable: false`, or resolve the reference through `WeatherSource`. |
| L2 | `apps/bff/src/graphql/schema.ts:61-77` | The JSON scalar turns variables inside a literal into null (`params:{city:$c}` fails). | Handle `Kind.VARIABLE` using `variables`. |
| L3 | `apps/bff/src/app.ts:57` | `_service { sdl }` exposes the schema while introspection is off (confirmed live). | Block `_service` and `_entities` for public callers, or document the exception. |
| L4 | `docs/calls-and-merge.md:205` | The doc says a wrong-shape wttr.in reply is retried; the code doesn't retry it. | Fix the doc or the code. |
| L5 | `apps/bff/src/app.ts:66`; `docs/calls-and-merge.md:213` | The client can set `x-request-id` (confirmed live), but the doc says the server sets it. | Generate the id on the server; log a client-sent id separately. |
| L6 | `packages/screen-registry/src/dynamo.ts:88-90,214-217` | *Plausible:* `publish` reads with eventual consistency and works out `previous` from a META read taken earlier. | Use `ConsistentRead`, and add a condition on the current live version. |
| L7 | `sdui-renderer-core/src/actions.ts:143-149` | A field value over 200 characters drops the action silently, with no toast. | Show the failure toast, or give `TextField.maxLength` a default. |
| L8 | `ui-native/src/components/index.ts:24`; `HourlyChart.tsx:35-72` | On mobile the skeleton covers the chart's heading and table; on the web it covers the chart only. | Cover only the chart card. |
| L9 | `ui-native/src/components/HourlyChart.tsx:60-70` | The native table has no column headers, so "0%" has no meaning when read aloud. | Add a header row, or a label on each row. |
| L10 | `ui-native/src/components/Choice.tsx:29-30` | The radio group's name comes from a prop that works only on Android, and its `nativeID` is built from the label. | Use `accessibilityLabel`, and `useId()` for the `nativeID`. |
| L11 | `apps/mobile/src/App.tsx:89,157-158` | The bottom safe area is ignored, so the toast sits on the home indicator. | Use safe-area insets. |
| L12 | `apps/mobile/src/bff.ts:23` | The reply is parsed as JSON before the status is checked, so an HTML 502 shows a JSON parse error. | Check the status or content type first. |
| L13 | `apps/studio/next.config.ts` | *Plausible:* the studio can be framed, so Publish could be clickjacked. | Send `frame-ancestors 'none'` and `X-Frame-Options: DENY`. |
| L14 | `.github/workflows/ci.yml:23,27,37,65,73` | Actions are pinned by tag, and checkout keeps its credentials. | Pin commit SHAs and set `persist-credentials: false`. |
| L15 | `README.md:165-167`; `docs/architecture.md:452` | The docs say the studio is local-only, which is true only under Docker (see H1). | Fix it together with H1. |

## What is good

- **Old apps:** fallbacks and renderer versions agree end to end (`minRendererFor`, `specFor`, `drawableFor`, the client fallback). A screen that fails the contract check is never sent. The GraphQL snapshot test uses `findBreakingChanges`.
- **Admin API:** the token is compared in constant time, with a minimum length, and `/admin` answers 404 without a token. Apollo's CSRF protection works (live). The proxies keep the token and `BFF_URL` on the server. The origin check resisted a spoofed `Host`.
- **Gemini proposals:** they follow a schema, may only touch `/spec`, refuse prototype keys, and are applied to a copy that is then checked against the contract. A person reviews every change, and only state path names are sent, never values.
- **Resilience:** `WeatherSource` never throws and maps failures to screen notices. Out-of-order mutation replies are ignored. Timeouts are layered (8 s at the BFF, 12 s on mobile).
- **Ops basics:** Docker ports are bound to 127.0.0.1, and the image runs as `node`. CI has minimal permissions and uses `pull_request`. The pnpm catalog is strict, with an `allowBuilds` allowlist. No full-length API key appears anywhere in git history.

## Not covered

- No real phone or simulator; mobile findings are from code and jsdom tests.
- The DynamoDB store was reviewed from code only (no DynamoDB Local in the review). M6 and L6 come from reading the code.
- No load tests. H2, M1 and M2 were shown with code and small live probes.
- The studio wasn't driven in a browser, and no admin mutations were sent.
- The remote web interface guidelines were applied from the skill's summary, not fetched.
