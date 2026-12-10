# Screen registry and studio

Screen layouts live in a database, not in the code. The **screen registry** keeps every version
of every layout. The **studio** edits a layout as raw JSON, previews it with live data, saves it
as a new version, publishes it, and rolls back. **Gemini** can propose a change described in
words; a person reviews it before it is saved. The app shows the published version without a
deploy.

![Editing and publishing a layout](diagrams/studio-publish.png)

## What is stored

The registry is one DynamoDB table, `sdui-screens`, with one partition per screen:

| pk | sk | Holds |
| --- | --- | --- |
| `SCREEN#weather.home` | `META` | `liveVersion`, `latestVersion`, `updatedAt`, `updatedBy` |
| `SCREEN#weather.home` | `V#0000000002` | One saved version: the layout as a JSON document (`template`), who saved it, when, a note, and `source` (`seed` or `studio`) |
| `SCREEN#weather.home` | `AUDIT#2026-12-10T10:02:11.000Z#k3j9a1` | One change: `seed`, `save` or `publish`, the version, who, when, the note |

- **Versions never change once saved.** Publishing only moves `liveVersion`. A rollback is
  publishing an older version, so nothing is ever lost.
- **The layout is stored as a document,** exactly as the studio shows it, and checked against the
  contract (Zod) when saved and again when read.
- **`rev` is set by the registry:** version 2 of `weather.home` is `weather.home@v2`, whatever
  the editor wrote there. The app shows it at the bottom of the page.
- **Two editors cannot overwrite each other.** A save names the newest version the editor started
  from (`baseVersion`). If someone saved since, the save is refused as a conflict, and the
  editor's text stays put. In DynamoDB this is a condition on the `META` row, in one transaction
  with the new version and its audit entry.

The code is in `packages/screen-registry`: the `ScreenRegistry` interface, the DynamoDB version
(`dynamo.ts`), a version in one local JSON file (`file.ts`) for running without a database, and
an in-memory version (`memory.ts`) for tests. All three behave the same and pass the same tests
(`registry.test.ts`).

### Where the starting layouts come from

The files in `modules/<name>/screens/*.json` are **starting data**. When the BFF starts, it loads
each one into the registry as live version 1, but only for screens the registry does not have yet
(`seedFromFiles`). Studio edits are never overwritten. So a changed starting file does not reach a registry that
already has the screen: paste it into the studio and publish it as a new version, or start over
by removing the database volume (`docker compose down -v`) or the `.data` file.

## How the BFF reads it

```
screen(id) ──▶ screen store ──▶ 30-second cache ──▶ registry.live(id) ──▶ DynamoDB
                                    ▲
             publish (this BFF) ────┘ clears the entry at once
```

- Each request reads the live layout through a short cache (`SCREEN_CACHE_MS`, 30 seconds), so
  most requests do not touch the database.
- A publish through this BFF clears that screen's entry, so the app changes on the next request.
  With several BFF copies, the others follow within the cache time.
- Drafts never reach the app; only `liveVersion` is read.

## The admin API

The studio talks to `/admin/graphql`, a second Apollo Server inside the same Hono app. It is not
part of the app's federated graph.

| Operation | Does |
| --- | --- |
| `screens` | Every screen with its live and newest version |
| `versions(screenId)`, `version(screenId, version)` | Saved versions, newest first, with the layout JSON |
| `audit(screenId)` | The change log, newest first |
| `preview(template, params)` | Checks a layout and fills it with real data, as the app would get it, without saving |
| `saveDraft(screenId, template, baseVersion, note)` | Saves a new version as a draft. Answers `problems` when the layout breaks the contract and `conflict` when someone saved first |
| `publish(screenId, version, note)` | Makes a version live. An older version is a rollback |
| `assistant` | Whether Gemini is on, and the models it tries |
| `proposeChange(screenId, template, instruction)` | Asks Gemini for a change in words. Answers the changed layout, the edits, a summary and any problems. Saves nothing |

**Who may call it.** Hono checks `Authorization: Bearer <ADMIN_TOKEN>` on every `/admin/*`
request (a constant-time comparison) and applies the rate limit. Without `ADMIN_TOKEN`, the admin
API does not exist (404). The editor's name comes from the `x-editor` header and is only a label
in the history.

In a product, Hono would check a token from the identity provider and an admin role instead, the
studio would have its own sign-in, and a second person could be required to approve a publish.

## The studio

`apps/studio` is a Next.js app on port 3300.

| Page | Shows |
| --- | --- |
| `/` | Every screen, its live and newest version, and the last change |
| `/screens/<id>` | The layout JSON editor, a live preview, versions, a comparison, the change log |

On a screen's page:

1. **Edit the JSON** in CodeMirror. Broken JSON is underlined as you type.
2. **The preview updates** after a short pause: the studio sends the layout to `preview`, which
   checks it and fills it with real weather for the city you choose. The app's own renderer draws
   it. Buttons in the preview do not call the BFF.
3. **Problems** from the contract check are listed, and **Save as draft** stays off until there
   are none.
4. **Save as draft** creates the next version, with an optional note. The app is unchanged.
5. **Compare** shows the line-by-line difference between the live version and the editor or any
   saved version.
6. **Publish** makes a version live. On an older version the button says **Roll back**.
7. **Ask Gemini**: describe a change, such as "Move the forecast above Right now". The proposal
   replaces the editor's text, the comparison shows before and after, the preview shows the
   result, and the note is filled in. **Undo** puts your text back. Nothing is saved until you
   save it.

The browser never sees the admin token. The studio's pages call the BFF from the server, and the
editor's calls go to the studio's own `/api/admin`, which adds the token and refuses requests
from other sites.

## Ask Gemini

![Asking Gemini for a change](diagrams/gemini-propose.png)

1. The studio sends the editor's layout and the request to `proposeChange`.
2. The BFF fills the screen's live layout with real data, only to learn the **names** of its data
   paths (`/weather/temperature`, `/weather/hourly`, ...). The values never go to Gemini.
3. It asks Gemini (`apps/bff/src/assistant`) with: the rules of the format, every component's
   props as JSON Schema from the contract, the layout, the data path names and the request.
   Gemini must answer JSON in a fixed shape (structured output): a summary and **JSON Patch**
   operations (RFC 6902).
4. The BFF applies the operations to a copy. Only paths under `/spec` may change, never the
   screen id or version, and prototype names are refused.
5. The result is checked against the contract, like any save. If it fails, Gemini is asked once
   more with the problems. If it still fails, the studio says so and leaves the editor alone.
6. If the request cannot be done with the catalog (a video player, say), Gemini makes no change
   and says why.

**Which model.** `GEMINI_MODEL` lists models to try in order; the default is
`gemini-3.8-flash,gemini-3.5-flash-lite`. A model that answers busy (503) or rate-limited (429)
gets one more try after 3 seconds, then the next model is asked. One that does not answer within
20 seconds, or cannot be reached, passes to the next model at once. The studio shows which model
answered. A request takes about 2 to 7 seconds.

**The key.** The BFF reads `GEMINI_API_KEY`, which is the key itself or the path of a file
holding it (anything with a slash, `~` or a leading `.` is taken as a path), then
`GEMINI_API_KEY_FILE`, which is always a path. A path that cannot be read is never sent as a key. In `.env` (ignored by git; see `.env.example`), `GEMINI_API_KEY_FILE=../SDUI/gemini_key.txt`
uses the key kept in the SDUI repo without copying it: the BFF's start script reads `.env`, and
Docker mounts that file into the BFF as a read-only secret. The key is sent to Google in the
`x-goog-api-key` header and is never logged, put in the container's environment, returned to
the studio or sent to the browser. Without it, the studio shows that AI edits are off.

**Limits and logs.** At most 20 requests a minute for the whole studio (`ASSISTANT_PER_MINUTE`),
and 3 to 500 characters per request. The BFF logs the screen, editor, model, number of attempts,
edits and problems, and the request's length, but not its text.

**When Gemini cannot be reached.** The studio and the BFF's log say why, in brackets:

| Reason | Usually means | Try |
| --- | --- | --- |
| `ENOTFOUND` | No DNS for generativelanguage.googleapis.com, or it is blocked | Another network, or ask IT to allow it |
| `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET` | A firewall, or the network needs a proxy | Set `HTTPS_PROXY=http://proxy:port` in `.env` |
| A certificate error, such as `UNABLE_TO_GET_ISSUER_CERT_LOCALLY` or `SELF_SIGNED_CERT_IN_CHAIN` | A company proxy that inspects HTTPS | Its certificate must be trusted: the BFF's start script uses the computer's trusted certificates (`--use-system-ca`); otherwise set `NODE_EXTRA_CA_CERTS=/path/to/company-ca.pem` |

The BFF's `start` and `dev` scripts run Node with `--use-system-ca` (trust the certificates the
operating system trusts, such as a company's) and `--use-env-proxy` (send requests through
`HTTPS_PROXY` when it is set). To test from the same computer, outside the app:

```bash
node --use-system-ca --use-env-proxy -e "fetch('https://generativelanguage.googleapis.com/v1beta/models').then(r => console.log('reached, status', r.status)).catch(e => console.log('not reached:', e.cause?.code ?? e.message))"
```

`reached, status 403` is good (no key was sent); `not reached: ...` gives the reason.

**Is the key right?** A wrong key gives a different message from "could not be reached":
Google has to answer before it can reject a key, so the studio shows, for example,
`answered 400 INVALID_ARGUMENT: API key not valid` or `answered 403 PERMISSION_DENIED`. To check
the network and the key together, run this in the weather-sdui folder. It reads the key from the
file and never prints it; change the path if your key file is elsewhere:

```bash
node --use-system-ca --use-env-proxy -e "const k=require('fs').readFileSync('../SDUI/gemini_key.txt','utf8').trim(); fetch('https://generativelanguage.googleapis.com/v1beta/models',{headers:{'x-goog-api-key':k}}).then(r=>console.log('status', r.status)).catch(e=>console.log('not reached:', e.cause?.code ?? e.message))"
```

| It prints | Means |
| --- | --- |
| `status 200` | The network and the key both work |
| `status 400` or `403` | Google was reached; the key is wrong, expired, or limited to certain addresses or apps |
| `not reached: ...` | A network problem; the code says which, as in the table above |
| `ENOENT` | The key file is not at that path. Fix it here and in `.env` |

**Tests** never call Gemini: `e2e/fake-gemini.mjs` stands in for it, and the unit tests use a
scripted model.

## Running it

`docker compose up -d --build` starts four containers (see [docker.md](docker.md) for the
docker CLI without Compose, and the database UI):

| Container | Port | Is |
| --- | --- | --- |
| `dynamodb` | 8000 | DynamoDB Local, with its data in the `dynamodb-data` volume |
| `bff` | 4200 | Creates the table if needed, loads the starting layouts, serves `/graphql` and `/admin/graphql`, calls Gemini when the studio asks |
| `web` | 3200 | The app |
| `studio` | 3300 | The studio |

All ports listen on this computer only. The admin token defaults to a local-only value. Copy
`.env.example` to `.env` (ignored by git) to set your own `ADMIN_TOKEN` and your
`GEMINI_API_KEY`.

### Without Docker: the file fallback

The BFF picks where screens are stored when it starts (`apps/bff/src/screens/registry.ts`):

| Setting | Storage |
| --- | --- |
| `DYNAMODB_TABLE` set | DynamoDB. `DYNAMODB_ENDPOINT` points at DynamoDB Local; leave it out for AWS. The BFF waits up to `DYNAMODB_WAIT_SEC` (10 seconds, 30 in production) for it |
| `DYNAMODB_TABLE` set, but DynamoDB does not answer | Outside production: the local file below, with a warning in the log. In production: the BFF stops with an error, so a wrong setting is never hidden |
| Nothing set (running with Node alone) | One JSON file, `.data/screen-registry.json` at the workspace root, or `SCREEN_REGISTRY_FILE`. Edits survive restarts; delete the file to start over |
| `SCREEN_REGISTRY=memory` | In memory, lost on stop. The browser tests use this, so each run starts clean |

The file is written to a temporary file first and then renamed, so a crash never leaves half a
file, and it is checked against the contract when read back. It suits one BFF on one computer;
several BFF copies need DynamoDB.

## Not built yet

- Gemini answering in a conversation, or editing several screens at once: each request is one
  change to one layout.
- A per-person AI limit: studio calls share one admin token and no session, so the limit is for
  the whole studio.
- Several environments (dev, prod): today there is one live version per screen.
- Sign-in, roles and approval by a second person.
- An index for listing screens: `screens` scans the table, which is fine for a few screens.
