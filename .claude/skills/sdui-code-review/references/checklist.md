# SDUI review checklist

These are the repo's own rules, which the vendor skills don't know. Each line is a question to answer for the code under review.

## Contract

- Is every component prop a strict Zod schema with `.describe()`? Is text bounded (`Words`, `Fixed`, max lengths)?
- Does a new component or prop raise `RENDERER_VERSION`, set `since` or `propsSince`, and appear in `SUPPORTED_RENDERERS`?
- Does a prop keep its meaning? A changed meaning needs a new component.
- Do `minRendererFor`, `specFor` and `drawableFor` agree? Does a fallback chain always end in something the oldest supported renderer draws, at most 3 deep?
- Are state references (`$state`, `$bindState`) limited to paths the screen's state schema defines?
- Is `scope:no-react` respected: no React, DOM or Next.js in the contract, renderer core, tokens or registry?
- Is the generated JSON Schema in step with Zod (the test, not a hand edit)?

## Screen registry

- Do versions never change once saved? Can publish, rollback and retire only move the live pointer or status?
- Does saving check the layout against the contract and its `minRenderer` before writing?
- Are concurrent saves safe (a `baseVersion` check, conditional writes in DynamoDB)?
- Do the file, memory and DynamoDB stores behave the same (shared tests)?

## BFF

- Is every change to the public schema additive? Is the snapshot updated?
- Is input from outside (GraphQL args, params, headers, cookies) parsed with Zod before use?
- Are limits in place: query depth, rate limit per session, body size, and timeouts on every outbound call?
- Is the admin API behind the token check, on every route under `/admin/*`, with no other way in?
- Are the assistant's prompt and output treated as untrusted? Is the model's patch checked against the contract and shown for review before any save?
- Does logging leave out tokens, cookies and keys? Does every error log carry the request id?
- Does a failure upstream (backend down, slow, bad reply) give a screen with a notice, not a 500?
- Is caching keyed by everything that changes the answer (screen, renderer version, params, units)?

## Backend stand-in

- Do the replies match `contracts/openapi/weather-core.yaml`? Is the generated client used rather than hand-written fetches?
- Are outside services called with values they can't misread (for example zip codes sent as `<zip>,us`)?
- Are retries bounded, timeouts set, and "not found" kept separate from "unavailable"?

## Web, studio and mobile

- Do clients talk only to the BFF (web through `/api/graphql`, studio through `/api/admin`)?
- Does the admin token stay on the server? Are origin and content-type checks kept on `/api/admin`?
- Are components the same on web and native: same props, same fallback behaviour, same telemetry (`node_fallback`, `prop_ignored`)?
- After an action, is focus kept or moved sensibly? Do skeletons cover only `.ui-data`?
- Is the page-weight budget (200 KB JS) respected? Is every new client dependency justified?
- Are styles from tokens only, with no hard-coded colours or sizes?

## Security

- Secrets: nothing committed, nothing logged. Is `.env` git-ignored, and is the key read from a file path?
- Cookies: are `httpOnly`, `secure` in production and `sameSite` set?
- CORS: is the list explicit, never `*` with credentials?
- Docker: are the images run as a non-root user where possible? Are the ports bound to localhost for admin tools?
- CI: are permissions minimal and actions pinned? Is it safe to run untrusted pull-request code?
- Is user-provided JSON (layouts, patches) size-limited and checked before it's stored or drawn?

## Tests

- Does each behaviour change have a test next to it? Do the e2e tests cover anything a person sees?
- Do the fakes (`e2e/fake-wttr.mjs`, `fake-gemini.mjs`) behave like the real services in the ways that matter, so a test can't pass while production fails?
- Are snapshots and screenshots updated on purpose, not blindly?
- Do the docs and the AGENTS.md files describe the code as it is?
