# Running with Docker

Six containers, plus an optional database UI:

| Container | Port | Is |
| --- | --- | --- |
| `dynamodb` | 8000 | DynamoDB Local: the screen registry, its data in a volume |
| `core` | 4300 | The weather backend stand-in; calls wttr.in |
| `flags` | 4400 | The feature flag service: which searches are on. Its own page at http://localhost:4400: sign in, on its own form, with your name and `FLAGS_ADMIN_TOKEN` (`local-only-flags-admin-token` unless `.env` sets one). Flags in a volume ([features.md](features.md#feature-flags)) |
| `bff` | 4200 | Hono + Apollo; reads layouts from DynamoDB, calls the weather backend and Gemini |
| `web` | 3200 | The app: http://localhost:3200/weather |
| `studio` | 3300 | The studio: http://localhost:3300 |
| `dynamodb-admin` (optional) | 8001 | A web UI for the database: http://localhost:8001 |

All ports listen on this computer only. The `core`, `flags`, `bff`, `web` and `studio` containers share one image,
built from the `Dockerfile`.

## Settings: the .env file

Copy `.env.example` to `.env` (ignored by git). Docker Compose reads it, and so does the BFF's
`start` script when running with Node alone. The docker CLI scripts below read the same names
from the environment instead.

| Setting | Default | What it does |
| --- | --- | --- |
| `GEMINI_API_KEY_FILE` | none | A file holding the Gemini key, relative to this folder. `../SDUI/gemini_key.txt` uses the key kept in the SDUI repo: it is mounted read-only, never copied. Without a key, AI edits in the studio are off |
| `GEMINI_API_KEY` | none | The key itself. Without Docker it may also be the path of a key file; with Docker, give a path in `GEMINI_API_KEY_FILE` instead, because the container cannot see your folders |
| `GEMINI_MODEL` | `gemini-3.8-flash,gemini-3.5-flash-lite` | Models to try in order |
| `ADMIN_TOKEN` | `local-only-admin-token` | Shared by the BFF and the studio. Set your own for anything but this computer |
| `SESSION_SECRET` | `local-only-session-secret-change-me-0123` | Signs the demo sign-in's tokens ([personas.md](personas.md)); 32 or more characters. The BFF will not start in production without it. Set your own for anything but this computer |

## With Docker Compose

The npm scripts in the README wrap these: `npm run docker:up`, `docker:tools`, `docker:logs`,
`docker:down` and `docker:reset`.

```bash
docker compose up -d --build                 # the four containers
docker compose --profile tools up -d         # the same, plus the database UI
docker compose logs -f bff                   # the BFF's log
docker compose down                          # stop; layouts stay in the volume
docker compose down -v                       # stop and delete the layouts and the flags; next start loads the starting layouts
```

### Live changes

`docker:up` runs a finished build, so a change needs a rebuild. While developing, use this instead:

```
npm run docker:dev
```

Compose's watch mode copies each file you save into the running container, and
`scripts/docker-dev.mjs` picks it up. The first start builds the image, which takes a few minutes.
After that:

| You change | It shows |
| --- | --- |
| The website's or the studio's own files, and their CSS | By itself, in about a second |
| `packages/sdui-contract` in the studio | By itself, in a second or two |
| A shared component in `packages/ui-web` | When you reload the page |
| A module, the BFF, the flag service or the backend stand-in | When you reload, after 2 to 8 seconds: the server restarts. A reload during the restart shows an error; try again |
| A layout in `modules/*/screens/` | After the BFF restarts. A new screen is live; a changed one arrives as a draft to publish in the studio |
| A dependency (`pnpm-lock.yaml`) | Compose rebuilds the image by itself |
| `.env`, the `Dockerfile` or a compose file | Stop it and start it again |

- It does not check types. Your editor does, and `npm run check` before you commit. A file with a
  syntax error is reported in the log as `[live] … not updated`, and the last good one keeps running.
- It uses the same ports, layouts and flags as `docker:up`, so it runs one or the other: starting
  either one replaces the other. **Ctrl+C** stops it; `npm run docker:up` goes back to the finished build.
- All the apps share one container, with about 1.2 GB of memory. Development pages are larger and
  slower than the real ones, so do not judge speed or page weight here.
- The phone app is not in Docker. Run `npm run mobile:web:local` or another script from
  [mobile.md](mobile.md#behind-a-vpn-or-with-no-phone) beside it; it updates live already.
- It needs Docker Compose 2.22 or newer (`docker compose version`). With the docker CLI alone there is
  no watch mode.

### Behind a company proxy: `SELF_SIGNED_CERT_IN_CHAIN`

A network that inspects HTTPS signs every site with its own root certificate. The image's Node
does not know it, so the build stops at `npm install -g pnpm` with `SELF_SIGNED_CERT_IN_CHAIN`,
and the backend could not reach wttr.in either. Trusting it on your computer
(`NODE_EXTRA_CA_CERTS` in your shell) does not reach inside the image.

Give the image the same file. If your shell already exports `NODE_EXTRA_CA_CERTS`, nothing more is
needed; otherwise set it in `.env` as an absolute path:

```
NODE_EXTRA_CA_CERTS=/Users/you/ca-bundle.pem
```

Then build again: `docker compose --profile tools up -d --build`. Compose passes the file to the
build as a secret (`extra_ca`). The Dockerfile adds it to the certificates Node trusts, and sets
`NODE_EXTRA_CA_CERTS` in the image, so npm and pnpm can download packages and the containers can
call out. Without the setting, an empty file is passed and only the usual certificates are
trusted. A root certificate is public, so it is fine in your local image; it is not in the repo.

On macOS, a file with the system's and your company's root certificates can be made with:

```
security find-certificate -a -p /Library/Keychains/System.keychain \
  /System/Library/Keychains/SystemRootCertificates.keychain > "$HOME/ca-bundle.pem"
```

## With the docker CLI only, without Compose

Two scripts run the same containers with plain `docker` commands. Run them from the repository
root, in bash (macOS, Linux, or Git Bash on Windows):

`npm run docker:cli:up` (and `docker:cli:tools`, `docker:cli:down`, `docker:cli:reset`) runs
the same scripts.

```bash
./scripts/docker-up.sh            # build, then start the four containers
./scripts/docker-up.sh --tools    # the same, plus the database UI
./scripts/docker-down.sh          # stop and remove them; layouts stay in the volume
./scripts/docker-down.sh --reset  # also delete the layouts
```

They read `GEMINI_API_KEY_FILE`, `ADMIN_TOKEN` and `NODE_EXTRA_CA_CERTS` from the environment, not from `.env`:
`GEMINI_API_KEY_FILE=../SDUI/gemini_key.txt ./scripts/docker-up.sh`. The key file defaults to
`../SDUI/gemini_key.txt`; if it is not there, AI edits are off. Compose and the scripts use the
same ports, so run one or the other.

What the script runs, step by step, if you prefer to type it (bash):

```bash
docker network create weather-sdui
docker volume create weather-sdui-dynamodb
docker build -t weather-sdui .

docker run -d --name wsdui-dynamodb --network weather-sdui --user root -w /home/dynamodblocal \
  -v weather-sdui-dynamodb:/home/dynamodblocal/data -p 127.0.0.1:8000:8000 \
  amazon/dynamodb-local:3.3.2 -jar DynamoDBLocal.jar -sharedDb -dbPath ./data

docker run -d --name wsdui-core --network weather-sdui -p 127.0.0.1:4300:4300 \
  -e HOST=0.0.0.0 -e PORT=4300 \
  weather-sdui node apps/core-stub/dist/server.js

docker run -d --name wsdui-bff --network weather-sdui -p 127.0.0.1:4200:4200 \
  -e HOST=0.0.0.0 -e PORT=4200 -e WEATHER_CORE_URL=http://wsdui-core:4300 \
  -e DYNAMODB_TABLE=sdui-screens -e DYNAMODB_ENDPOINT=http://wsdui-dynamodb:8000 \
  -e AWS_REGION=us-east-1 -e AWS_ACCESS_KEY_ID=local -e AWS_SECRET_ACCESS_KEY=local \
  -e ADMIN_TOKEN=local-only-admin-token \
  -v "$PWD/../SDUI/gemini_key.txt:/run/secrets/gemini_api_key:ro" \
  -e GEMINI_API_KEY_FILE=/run/secrets/gemini_api_key \
  weather-sdui node apps/bff/dist/server.js

docker run -d --name wsdui-web --network weather-sdui -p 127.0.0.1:3200:3200 -w /repo/apps/web \
  -e BFF_URL=http://wsdui-bff:4200 \
  weather-sdui node node_modules/next/dist/bin/next start -p 3200

docker run -d --name wsdui-studio --network weather-sdui -p 127.0.0.1:3300:3300 -w /repo/apps/studio \
  -e BFF_URL=http://wsdui-bff:4200 -e ADMIN_TOKEN=local-only-admin-token \
  weather-sdui node node_modules/next/dist/bin/next start -p 3300

# Optional: the database UI
docker run -d --name wsdui-dynamodb-admin --network weather-sdui -p 127.0.0.1:8001:8001 \
  -e DYNAMO_ENDPOINT=http://wsdui-dynamodb:8000 -e AWS_REGION=us-east-1 \
  -e AWS_ACCESS_KEY_ID=local -e AWS_SECRET_ACCESS_KEY=local \
  aaronshaf/dynamodb-admin:5.3.4
```

Leave out the two Gemini lines (`-v ...gemini_key.txt...` and `-e GEMINI_API_KEY_FILE=...`) when
there is no key file: Docker would otherwise create an empty folder at that path. Wait for
`docker logs wsdui-bff` to say `BFF listening` before starting `web` and `studio`.

To stop: `docker rm -f wsdui-dynamodb-admin wsdui-studio wsdui-web wsdui-bff wsdui-flags wsdui-core wsdui-dynamodb`,
then `docker network rm weather-sdui`. `docker volume rm weather-sdui-dynamodb` deletes the
layouts.

In PowerShell, write each command on one line, or end lines with a backtick instead of `\`, and
use `${PWD}` in the key path: `-v "${PWD}\..\SDUI\gemini_key.txt:/run/secrets/gemini_api_key:ro"`.

## A UI for the database

With Docker, `dynamodb-admin` shows the `sdui-screens` table at http://localhost:8001. Start it
with `docker compose --profile tools up -d`, or `./scripts/docker-up.sh --tools`.

What you see, one row per item (see [registry-and-studio.md](registry-and-studio.md#what-is-stored)):

- `META`: which version is live and which is the newest;
- `V#0000000001`, `V#0000000002`, ...: each saved layout, with its JSON under `template`;
- `AUDIT#...`: the change log.

**Use it to look, not to edit.** It can change or delete items directly, which skips the contract
check, the conflict check, the change log and the BFF's cache. Change layouts in the studio.

Other options:

- **NoSQL Workbench**, AWS's desktop app, connects to DynamoDB Local at `localhost:8000` (any
  access key and secret).
- **The AWS CLI**: `aws dynamodb scan --table-name sdui-screens --endpoint-url http://localhost:8000`
  (with any keys, such as `AWS_ACCESS_KEY_ID=local AWS_SECRET_ACCESS_KEY=local AWS_REGION=us-east-1`).
- **Without Docker** there is no database: the BFF keeps layouts in `.data/screen-registry.json`,
  a plain JSON file you can open in any editor. The studio is the UI for both.

## macOS without Docker Desktop

The `docker` command alone does not run containers or include Compose. One way, with Homebrew:

```bash
brew install colima docker docker-compose   # an engine, the CLI and the Compose plugin
colima start                                # start the engine
```

So that `docker compose` finds the plugin, add this to `~/.docker/config.json` (Homebrew prints
the exact folder when it installs `docker-compose`):

```json
{ "cliPluginsExtraDirs": ["/opt/homebrew/lib/docker/cli-plugins"] }
```

Check with `docker compose version`. Without the plugin, `docker-compose up -d --build` (with a
hyphen) works too, or use the scripts above, which need no Compose at all. Docker's own
instructions: install a Compose binary from its GitHub releases page into
`~/.docker/cli-plugins/docker-compose`. These macOS steps were not tried on a Mac here.

On a Mac with Node.js 27, run the apps in Docker, or switch to Node.js 26 for `npm run`/`npx`
commands: Next.js 16.5 fails on Node 27 with `hasOwnProperty is not a function`.
