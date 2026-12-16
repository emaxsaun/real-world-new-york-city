# Real World: New York City — one Bun process, one SQLite file.
FROM oven/bun:1.4.4 AS build
WORKDIR /app

# Dependencies first, so a code-only change reuses the layer. Commit
# bun.lock once you have run `bun install` locally and this becomes a
# frozen, reproducible install automatically.
COPY package.json bun.lock* ./
RUN if [ -f bun.lock ]; then bun install --frozen-lockfile; else bun install; fi

COPY tsconfig.base.json ./
COPY client ./client
COPY server ./server
RUN bun run build

FROM oven/bun:1.4.4
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/client/dist ./client/dist
COPY --from=build /app/server ./server

# Render sets PORT (10000 by default); the server binds 0.0.0.0 on it.
# DATABASE_PATH should point at a persistent disk — see render.yaml.
EXPOSE 10000
CMD ["bun", "server/src/index.ts"]
