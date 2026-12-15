# Continue this project: a prompt for another agent

Paste the prompt below into any coding agent or model, with this repository open. It points to what
the repository already documents, and adds what only a person who was here would know: where things
stand, how the owner works, and what is left.

Keep it true. Update **Where it stands** and **What is left** in the same change as the work.

## The prompt

```text
You are taking over weather-sdui, a public proof of concept for server-driven UI. A BFF merges a
stored, versioned screen layout with live data, and a website (Next.js) and a phone app (Expo) draw
the same screen. A studio edits, previews, publishes and rolls back layouts without a deploy.

Before changing anything:
1. Read AGENTS.md: the commands, the rules that always apply, the definition of done. The nearest
   AGENTS.md to the file you change wins.
2. Read README.md, then docs/architecture.md.
3. Read docs/continue-prompt.md: where it stands, what is left, how the owner works.
4. Run: npm run setup, then npm run check. Both must pass before you start. If not, say so first.
5. Run git log --oneline -15 and git status. Do not touch work that is not committed yet.

Read these when the work calls for them:
- Adding a page or an API: docs/add-a-page-or-api.md
- Choosing an approach, and which tests a change needs: docs/decision-trees.md
- Layout versions, publishing, the studio, Ask Gemini: docs/registry-and-studio.md
- Searches and feature flags: docs/features.md
- Personas and permissions: docs/personas.md
- The phone app, and running it behind a VPN: docs/mobile.md
- Docker, live changes, company proxies: docs/docker.md

How to work:
- Branch first; never work on main. One subject per commit.
- Do not commit, push or merge until the owner says so. Each yes covers that one change.
- Run it, do not assume. After npm run check, run npm run build and npm run e2e for anything a person
  sees, and open the page. Report what failed or was not tested.
- This repository is public. No employer, client or internal project names, no internal design
  documents, no personal details, no tokens. Never open or print .env or a key file.
- Write in plain English, in the app, the docs and your messages. Short sentences. No jargon.
- Update the docs that describe what you changed, in the same change.

Start by telling me, in a few lines: what state the repository is in, what you would do next and why,
and anything in the docs that does not match the code. Then wait for my answer.
```

To give it a task at once, replace the last paragraph of the prompt, such as: "Your task: a props form
for lists in the studio. Tell me your plan in a few lines, then build it."

## Where it stands

As of 15 December 2026. `main` passes CI: types, unit tests, boundary rules, 50 browser tests,
accessibility checks, and screenshots on Windows and Linux.

**Working**

- Weather by city, zip code, airport, and latitude and longitude. The place and the units carry across
  the weather pages. Pages: weather, alerts, 3-day outlook, station readings (Expert only), and about
  (off by default).
- The studio: an outline with move, remove and a props form; live data picked from a list; the JSON;
  compare, publish, roll back; pages made without code; Ask Gemini.
- Layouts can show any field the backend sends, under `/report`. An app gets only the ones its layout
  uses.
- Feature flags through OpenFeature, with their own service and page.
- The page generator, for existing data, a new API, or no data.

**Know before you change something**

- **The website is at 199 KB of its 200 KB JavaScript budget.** A test fails above it. Code only the
  studio needs goes in `packages/sdui-contract/src/studio/`.
- A **changed** layout file arrives in a registry that already has that screen as a **draft**.
  Someone must publish it. A new one is live at once.
- The page generator's `--source` and `--endpoint` loaders read only `?city=`. Use `lookUpPlace`, so
  a page follows every search.
- A new page changes `apps/bff/src/screens/__snapshots__/files.test.ts.snap`. `npm run check` writes
  it on your computer; CI fails if it is not committed.
- Next.js calls itself `localhost` whatever the address bar says. Origin checks go through
  `ownOrigin` in each app's `src/origin.ts`.
- A changed page needs new screenshots for Windows **and** Linux. Take the Linux ones from the CI run's
  `screenshots` artifact.

**Not tested**

- The phone app in an iOS simulator or an Android emulator, and its offline and native scripts. It is
  tested in a browser, and was tried once on a real phone.
- The studio with many screens, or with several people at once.

## What is left

In the order suggested, from most to least useful. Each is its own change.

| # | What | Why | Start at |
| --- | --- | --- | --- |
| 1 | Edit lists in the studio's props form, such as a Choice's options | Still needs the JSON | `apps/studio/src/editor/PropsForm.tsx` |
| 2 | Edit actions (`on`) and `visible` in a form | Still needs the JSON | The same, and `packages/sdui-contract/src/studio/` |
| 3 | Have the page generator use `lookUpPlace` | New pages ignore zip, airport and coordinates until edited | `tools/generators/page/generator.cjs` |
| 4 | Sign-in and roles for the studio | Anyone who can open it can publish, and the name in the history is whatever they type. Needed before hosting it | `apps/studio/app/api/admin/route.ts` |
| 5 | A second person approves a publish | Needs 4 | `apps/bff/src/admin/` |
| 6 | Separate test and live environments | One live version per screen today | `packages/screen-registry/` |
| 7 | A real home page | It is a list of links | `apps/web/app/page.tsx` |
| 8 | Recent or saved places | People retype a city | `modules/weather/` |
| 9 | Show a new layout to a share of people first | Flags are on or off for everyone | `apps/flags/`, `apps/bff/src/flags.ts` |

Smaller gaps are under "Not built" in [pages.md](pages.md#not-built),
[personas.md](personas.md#not-built) and [registry-and-studio.md](registry-and-studio.md#not-built-yet).

## What is not in the repository

| Missing | Where it comes from | Without it |
| --- | --- | --- |
| `.env` | Copy `.env.example` | Local defaults are used |
| A Gemini key | The owner, in a file `GEMINI_API_KEY_FILE` names | Ask Gemini is off; everything else works |
| Layouts edited in the studio | Each computer's own Docker volume, or `.data/` | You get the starting layouts in `modules/*/screens/` |
| The vendor agent skills | `npx skills install` | The repository's own skills still work |
