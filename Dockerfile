# syntax=docker/dockerfile:1
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json ./
RUN npm install --no-audit --no-fund

COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    MONOMORY_MODE=app \
    MONOMORY_PORT=3300 \
    MONOMORY_BIND_HOST=0.0.0.0 \
    MONORITY_DATA_FILE=/data/memory.sqlite

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/src/domain ./src/domain
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/bin ./bin

RUN mkdir -p /data && chown -R node:node /data /app
USER node

VOLUME ["/data"]
EXPOSE 3300

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3300/api/health || exit 1

CMD ["node", "bin/monomory.mjs", "app", "--host", "0.0.0.0", "--port", "3300"]
