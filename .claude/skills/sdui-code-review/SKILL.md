---
name: sdui-code-review
description: Reviews code in this repo against its own rules (AGENTS.md files, screen contract, renderer versions, boundaries) and against the vendor skills for React, Next.js, React Native, json-render, GraphQL, accessibility, performance and security. It reports ranked, verified findings. Use when asked to review a change, a branch, a pull request, a folder or the whole repo, or to do a deep dive or audit.
---

# SDUI code review

A review looks along two lines. The first is the repo's own rules: the AGENTS.md files and `references/checklist.md`. The second is the vendor skills that own each technology. Report only findings you have verified in the code, ranked by severity.

## 1. Scope

| Asked for | Review |
| --- | --- |
| A change, branch or pull request | `git diff <base>...HEAD`, plus the files it touches, read in full |
| A folder | Every source file in it |
| The whole repo, a deep dive or an audit | Every area in the table below |

Skip generated and vendor files: `dist/`, `.next/`, `contracts/screen/screen.schema.json`, `modules/*/schemas/`, `input.schema.json`, `packages/api-clients/src/generated/`, `pnpm-lock.yaml`, and the vendor skill folders.

## 2. Areas and the skills that own them

| Area | Paths | Skills to load |
| --- | --- | --- |
| Contract and renderer core | `packages/sdui-contract`, `packages/sdui-renderer-core`, `packages/screen-registry` | `json-render-core`, checklist §Contract |
| BFF and GraphQL | `apps/bff`, `modules/*/bff`, `contracts/graphql` | `apollo-server`, `apollo-federation`, `graphql-schema`, `graphql-operations`, checklist §BFF |
| Backend stand-in | `apps/core-stub`, `contracts/openapi`, `packages/api-clients` (not generated) | checklist §Backend |
| Web and studio | `apps/web`, `apps/studio`, `packages/ui-web`, `packages/design-tokens`, `modules/*/web` | `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines`, `json-render-react`, `json-render-next`, `accessibility`, `performance` |
| Mobile | `apps/mobile`, `packages/ui-native`, `modules/*/mobile` | `vercel-react-native-skills`, `json-render-react-native` |
| Security, across everything | All of the above, plus `Dockerfile`, `docker-compose.yml`, `.github/` | `sentry-security-review`, checklist §Security |
| Workspace and tests | `nx.json`, `pnpm-workspace.yaml`, `eslint.config.mjs`, `e2e/`, CI | `nx-workspace`, checklist §Tests |

**Whole repo:** review each area separately. Where the Agent tool is available and the person asked for a full review, give each area to its own subagent in parallel. Each subagent gets:
- the area's paths;
- the skills to load, by name;
- `references/checklist.md`;
- the output format below.

Each subagent reads the files in full and reports findings, not summaries. Then you verify and merge what they return.

**A change:** use only the areas it touches, and also ask what the diff could break elsewhere, such as an old app, the e2e tests or the docs.

## 3. Verify every finding

Before reporting a finding:
- open the code at the cited line;
- follow the call path far enough to show a real failure (inputs, then wrong output, crash or exposure);
- check that the docs or a test don't already make it intentional.

Drop what you can't show. Mark a finding *plausible* only when it depends on deployment details that aren't in the repo.

## 4. Severity

| Severity | Meaning |
| --- | --- |
| **Critical** | Security exposure, data loss, or an old app getting a screen it can't draw |
| **High** | Wrong behaviour that users will hit, a broken contract or boundary rule, or a missing check on input from outside |
| **Medium** | Performance, accessibility or resilience problems with a real effect; tests that can pass while the feature is broken |
| **Low** | Maintainability problems and drift between docs and code |
| **Nit** | Style. Report nits only when asked |

## 5. Output

Write the review to `docs/reviews/<YYYY-MM-DD>-<scope>.md` (for a pull request, also post the summary). The file contains:

1. **Summary:** counts by severity and the three things to fix first.
2. **Findings table:** severity, `file:line`, the finding in one sentence, the failure scenario, the fix, and the rule or skill it comes from.
3. **What is good:** strengths worth keeping, so a fix doesn't undo them.
4. **Not covered:** areas or checks that weren't done.

Don't change code during a review. Offer the fixes as a separate step.
