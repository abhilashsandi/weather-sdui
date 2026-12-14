#!/usr/bin/env bash
# Runs weather-sdui with the docker CLI alone, without Docker Compose: the same containers as
# docker-compose.yml. Run from the repository root:  ./scripts/docker-up.sh  [--tools]
#
# Settings (environment variables, all optional):
#   GEMINI_API_KEY_FILE  file holding the Gemini key, relative to the repo (default ../SDUI/gemini_key.txt)
#   ADMIN_TOKEN          shared by the BFF and the studio (default local-only-admin-token)
#   SESSION_SECRET       signs the demo sign-in's tokens, 32+ characters (default local only)
#   NODE_EXTRA_CA_CERTS  a PEM file of extra root certificates, for a network that inspects HTTPS
#   FLAGS_ADMIN_TOKEN    the password for the flag service's page at :4400 (default local only)
#   --tools              also start the database UI on http://localhost:8001
set -euo pipefail

# Git Bash on Windows: keep paths such as /home/... as they are, and use C:/... for mounts.
export MSYS_NO_PATHCONV=1
ROOT="$(cd "$(dirname "$0")/.." && (pwd -W 2>/dev/null || pwd))"
NET=weather-sdui
ADMIN_TOKEN="${ADMIN_TOKEN:-local-only-admin-token}"
SESSION_SECRET="${SESSION_SECRET:-local-only-session-secret-change-me-0123}"
FLAGS_ADMIN_TOKEN="${FLAGS_ADMIN_TOKEN:-local-only-flags-admin-token}"
KEY_FILE="${GEMINI_API_KEY_FILE:-../SDUI/gemini_key.txt}"
case "$KEY_FILE" in /* | [A-Za-z]:*) ;; *) KEY_FILE="$ROOT/$KEY_FILE" ;; esac

docker network inspect "$NET" >/dev/null 2>&1 || docker network create "$NET" >/dev/null
docker volume inspect weather-sdui-dynamodb >/dev/null 2>&1 || docker volume create weather-sdui-dynamodb >/dev/null
docker volume inspect weather-sdui-flags >/dev/null 2>&1 || docker volume create weather-sdui-flags >/dev/null
# A network that inspects HTTPS: its root certificate goes into the build as a secret.
CA_ARGS=()
if [ -n "${NODE_EXTRA_CA_CERTS:-}" ] && [ -f "$NODE_EXTRA_CA_CERTS" ]; then CA_ARGS=(--secret "id=extra_ca,src=$NODE_EXTRA_CA_CERTS"); fi
DOCKER_BUILDKIT=1 docker build "${CA_ARGS[@]}" -t weather-sdui "$ROOT"

# The database, its data in a volume.
docker run -d --name wsdui-dynamodb --network "$NET" --user root -w /home/dynamodblocal \
  -v weather-sdui-dynamodb:/home/dynamodblocal/data -p 127.0.0.1:8000:8000 \
  amazon/dynamodb-local:3.3.2 -jar DynamoDBLocal.jar -sharedDb -dbPath ./data

# The weather backend: a stand-in domain service with the wttr.in adapter.
docker run -d --name wsdui-core --network "$NET" -p 127.0.0.1:4300:4300 \
  -e HOST=0.0.0.0 -e PORT=4300 \
  weather-sdui node apps/core-stub/dist/server.js

# The feature flag service, on its own: OFREP for the BFF, its own page to switch flags; flags in a volume.
docker run -d --name wsdui-flags --network "$NET" -p 127.0.0.1:4400:4400 \
  -e HOST=0.0.0.0 -e PORT=4400 -e FLAGS_FILE=/data/flags.json -e FLAGS_ADMIN_TOKEN="$FLAGS_ADMIN_TOKEN" \
  -v weather-sdui-flags:/data \
  weather-sdui node apps/flags/dist/server.js

# The Gemini key file is mounted read-only, never copied. Without it, AI edits are off.
KEY_ARGS=()
if [ -f "$KEY_FILE" ]; then
  KEY_ARGS=(-v "$KEY_FILE:/run/secrets/gemini_api_key:ro" -e GEMINI_API_KEY_FILE=/run/secrets/gemini_api_key)
else
  echo "No Gemini key file at $KEY_FILE: AI edits will be off."
fi

docker run -d --name wsdui-bff --network "$NET" -p 127.0.0.1:4200:4200 \
  -e HOST=0.0.0.0 -e PORT=4200 \
  -e WEATHER_CORE_URL=http://wsdui-core:4300 -e CORS_ORIGINS="${CORS_ORIGINS:-http://localhost:8081}" \
  -e DYNAMODB_TABLE=sdui-screens -e DYNAMODB_ENDPOINT=http://wsdui-dynamodb:8000 \
  -e AWS_REGION=us-east-1 -e AWS_ACCESS_KEY_ID=local -e AWS_SECRET_ACCESS_KEY=local \
  -e ADMIN_TOKEN="$ADMIN_TOKEN" -e SESSION_SECRET="$SESSION_SECRET" "${KEY_ARGS[@]}" \
  -e FLAGS_URL=http://wsdui-flags:4400 \
  weather-sdui node apps/bff/dist/server.js

echo "Waiting for the BFF..."
for _ in $(seq 1 60); do
  [ "$(docker inspect -f '{{.State.Running}}' wsdui-bff)" = true ] && docker exec wsdui-bff wget -qO /dev/null http://127.0.0.1:4200/health 2>/dev/null && break
  sleep 1
done

docker run -d --name wsdui-web --network "$NET" -p 127.0.0.1:3200:3200 -w /repo/apps/web \
  -e BFF_URL=http://wsdui-bff:4200 \
  weather-sdui node node_modules/next/dist/bin/next start -p 3200

docker run -d --name wsdui-studio --network "$NET" -p 127.0.0.1:3300:3300 -w /repo/apps/studio \
  -e BFF_URL=http://wsdui-bff:4200 -e ADMIN_TOKEN="$ADMIN_TOKEN" \
  weather-sdui node node_modules/next/dist/bin/next start -p 3300

if [ "${1:-}" = "--tools" ]; then
  docker run -d --name wsdui-dynamodb-admin --network "$NET" -p 127.0.0.1:8001:8001 \
    -e DYNAMO_ENDPOINT=http://wsdui-dynamodb:8000 -e AWS_REGION=us-east-1 \
    -e AWS_ACCESS_KEY_ID=local -e AWS_SECRET_ACCESS_KEY=local \
    aaronshaf/dynamodb-admin:5.3.4
fi

echo "App: http://localhost:3200/weather   Studio: http://localhost:3300"
[ "${1:-}" = "--tools" ] && echo "Database UI: http://localhost:8001"
exit 0
