# One image for both parts; docker-compose.yml runs it as the BFF and as the website.
FROM node:26-alpine
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1 NX_DAEMON=false NX_NO_CLOUD=true
# pnpm is installed inside the image only.
RUN npm install -g pnpm@12.26.0
COPY . .
RUN pnpm install --frozen-lockfile && pnpm exec nx run-many -t build --skip-nx-cache
ENV NODE_ENV=production
USER node
