FROM node:24.22.3-bookworm-slim AS build
WORKDIR /app
RUN npm install -g pnpm@12.29.0
COPY . .
ENV HUSKY=0 NEXT_TELEMETRY_DISABLED=1 BUILD_CONTAINER=1
RUN pnpm install --frozen-lockfile && pnpm build && mkdir -p __APP__public

FROM node:24.22.3-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/__APP__.next/standalone ./
COPY --from=build --chown=node:node /app/__APP__.next/static ./__APP__.next/static
COPY --from=build --chown=node:node /app/__APP__public ./__APP__public
USER node
EXPOSE 3000
CMD ["node","__APP__server.js"]
