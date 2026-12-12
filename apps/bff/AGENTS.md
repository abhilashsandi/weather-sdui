# apps/bff

Hono serves the HTTP side: request id, session cookie, rate limit, CORS, health, web vitals and the admin token. Apollo Server answers `/graphql`, a Federation 2 subgraph. A second Apollo Server answers the studio's `/admin/graphql`. Read `src/app.ts` first.

- **No business logic here.** Types, resolvers and screen data come from modules (`src/modules.ts`, `BffModule` in `sdui-contract`). Add a module there; don't add weather code here.
- **Screens are built in `src/screens/builder.ts`:**
  1. The registry layout is picked for the caller's renderer version.
  2. Module data is merged into `state`.
  3. Fallbacks are swapped in.
  4. The contract is checked.

  A screen that fails the check is never sent.
- **GraphQL:**
  - Changes are additive only.
  - `src/graphql/schema.test.ts` compares with `contracts/graphql/bff.graphql`. After an intended addition, run `npm run schema:update`.
  - Keep the depth limit (`src/graphql/limits.ts`).
  - Introspection and stack traces stay off in production.
- **Admin API:**
  - Every route under `/admin/*` sits behind `adminAuth` (constant-time token compare) and the rate limit.
  - Never add an admin route outside that prefix.
- **Assistant (`src/assistant/`):**
  - Gemini proposes a JSON Patch, which is checked against the contract before anyone sees it.
  - Treat the model's output and the user's request as untrusted text.
  - Tests use `e2e/fake-gemini.mjs` or a fake `JsonModel`, never the real API.
- **Logging:** pino, with the request id. Never log tokens, cookies or the Gemini key.
- **Tests:** `npx nx run @weather-sdui/bff:test`. `src/app.test.ts` drives the whole Hono app with `app.request`.
