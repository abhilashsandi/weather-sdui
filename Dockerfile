# One image for both parts; docker-compose.yml runs it as the BFF and as the website.
FROM node:26-alpine
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1 NX_DAEMON=false NX_NO_CLOUD=true
# pnpm is installed inside the image only.
RUN npm install -g pnpm@12.26.0
COPY . .
# The mobile app is built by Expo, not run here, so its packages stay out of the image.
RUN pnpm --filter '!@weather-sdui/mobile' --filter '!@weather-sdui/ui-native' install --frozen-lockfile \
  && pnpm exec nx run-many -t build --skip-nx-cache --exclude=@weather-sdui/mobile,@weather-sdui/ui-native
ENV NODE_ENV=production
USER node
