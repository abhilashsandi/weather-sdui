# syntax=docker/dockerfile:1
# One image for both parts; docker-compose.yml runs it as the BFF and as the website.
FROM node:26-alpine
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1 NX_DAEMON=false NX_NO_CLOUD=true
# On a network that inspects HTTPS, such as a company proxy, its root certificate must be trusted:
# for npm and pnpm to download packages here, and for the backend to call wttr.in later. It comes
# in as the build secret extra_ca (docker-compose.yml passes NODE_EXTRA_CA_CERTS's file). Node
# then trusts the usual certificates and that one. Without it, nothing changes.
RUN --mount=type=secret,id=extra_ca,required=false \
  { cat /etc/ssl/certs/ca-certificates.crt 2>/dev/null || true; } > /usr/local/share/node-ca.pem \
  && if [ -s /run/secrets/extra_ca ]; then cat /run/secrets/extra_ca >> /usr/local/share/node-ca.pem; fi
ENV NODE_EXTRA_CA_CERTS=/usr/local/share/node-ca.pem
# pnpm is installed inside the image only.
RUN npm install -g pnpm@12.26.0
COPY . .
# The mobile app is built by Expo, not run here, so its packages stay out of the image.
RUN pnpm --filter '!@weather-sdui/mobile' --filter '!@weather-sdui/ui-native' install --frozen-lockfile \
  && pnpm exec nx run-many -t build --skip-nx-cache --exclude=@weather-sdui/mobile,@weather-sdui/ui-native
ENV NODE_ENV=production
# Where the flag service keeps its flags: a volume in docker-compose.yml, writable by the node user.
RUN mkdir -p /data && chown node:node /data
USER node
