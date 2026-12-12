# apps/studio

The Next.js studio. It edits a screen layout as JSON (CodeMirror), previews it with live data, saves drafts, publishes, rolls back and retires versions, and asks Gemini for a change. The editor is in `src/editor/`.

- **The admin token stays on the server.** `app/api/admin/route.ts` adds it and forwards to the BFF's `/admin/graphql`. It refuses other origins and non-JSON requests; keep those checks.
- **Version rules:**
  - A published version is never edited.
  - Saving makes a new draft.
  - Publishing, rollback and retire go through the admin API.
- **AI proposals are reviewed before saving:** the diff view comes first, then "Save as draft". Never auto-save or auto-publish a model's patch.
- **Labels are part of the e2e tests.** "Propose change", "Save as draft", "Publish vN", "Roll back to vN" and "Retire version N" are matched in the tests: change both together.
- **Tests:** `e2e/tests/studio.spec.ts`. Keep axe passing.
