#!/usr/bin/env bash
# Stops and removes the containers from docker-up.sh. The database volume stays, so layouts are
# kept; add --reset to remove it too and start again from the starting layouts.
set -uo pipefail
docker rm -f wsdui-dynamodb-admin wsdui-studio wsdui-web wsdui-bff wsdui-flags wsdui-core wsdui-dynamodb 2>/dev/null
docker network rm weather-sdui >/dev/null 2>&1
if [ "${1:-}" = "--reset" ]; then docker volume rm weather-sdui-dynamodb weather-sdui-flags >/dev/null && echo "Database and flags removed."; fi
exit 0
