---
name: graphql-change
description: Changes the BFF's public GraphQL schema (a Federation 2 subgraph) without breaking deployed web and mobile clients. It covers types, fields, arguments, resolvers, the schema snapshot and client operations. Use when asked to add or change a query, mutation, field, argument or type in apps/bff or a module's bff/schema.ts.
---

# Change the GraphQL schema safely

Old apps stay in use for months, so the public schema only grows. `apps/bff/src/graphql/schema.test.ts` compares the built schema with `contracts/graphql/bff.graphql` and fails on a breaking change. The `apollo-server`, `apollo-federation` and `graphql-schema` skills hold the general rules; this one holds the repo's.

1. **Find the owner.**
   - Module types and resolvers live in `modules/<module>/bff/schema.ts` and `resolvers.ts`.
   - Host types (screen, ClientContext) live in `apps/bff/src/graphql/schema.ts`.
   - Modules extend `Query` and `Mutation`; they never copy them.
2. **Additive changes only.** Add new fields, new optional arguments and new enum values that clients can ignore.
   - Never remove or rename anything, make an argument required, or change a type.
   - For a breaking need, add a new field and mark the old one `@deprecated(reason: "...")`.
3. **Federation:** keep `@key(fields: "id")` on entities and resolve references (`__resolveReference`). Don't put business logic in the host.
4. **Resolvers:**
   - Read data through the module's source (such as `WeatherSource`), never a client directly.
   - Validate input with the module's Zod rules.
   - Return the action-reply shape (`ActionReply`) for mutations that update a screen.
5. **Clients:** update the operations in `modules/<module>/web/mutations.ts` and the mobile app if they use the field. Don't add queries that go past the depth limit of 8.
6. **Snapshot:** run `npm run schema:update` and review the diff of `contracts/graphql/bff.graphql`. It should show only additions.
7. **Tests:** add a resolver test (`modules/<module>/bff/weather.test.ts` or `apps/bff/src/app.test.ts`), then run `npm run check`.
