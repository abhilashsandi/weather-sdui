@AGENTS.md

## Claude Code

Project skills live in `.claude/skills/`.

The skills written for this repo, committed:

| Skill | Use it to |
| --- | --- |
| `add-sdui-component` | Add a component: contract, web, mobile, renderer version, fallback, tests |
| `add-feature` | Add a feature to a module, such as search by airport code |
| `change-screen-layout` | Change a screen layout file and check it against every renderer |
| `graphql-change` | Change the BFF's GraphQL schema without breaking clients |
| `renderer-compat-check` | Check what an older app gets from a running BFF |
| `sdui-code-review` | Review a change or the whole repo against these rules and the vendor skills |

Vendor skills are pinned in `skills-lock.json` and restored with `npx skills install`; their folders are not committed.

| Area | Vendor skills |
| --- | --- |
| React and Next.js | `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines` |
| React Native | `vercel-react-native-skills` |
| json-render | `json-render-core`, `json-render-react`, `json-render-react-native`, `json-render-next` |
| GraphQL | `apollo-server`, `apollo-federation`, `graphql-schema`, `graphql-operations` |
| Nx | `nx-workspace`, `nx-run-tasks` |
| Web quality | `accessibility`, `performance` |
| Review | `sentry-security-review`, `find-bugs` |

For library documentation, use Context7 (`npx ctx7@latest`) rather than memory.
