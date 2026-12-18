# syntax=docker/dockerfile:1
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY . .
RUN npm run build:dist && npm prune --omit=dev

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    MONOMORY_MODE=app \
    MONOMORY_PORT=3300 \
    MONOMORY_BIND_HOST=0.0.0.0 \
    MONORITY_DATA_FILE=/data/memory.sqlite

# Zero TypeScript source files shipped: only compiled minified dist/ and runtime dependencies
COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist

RUN mkdir -p /data && chown -R node:node /data /app
USER node

VOLUME ["/data"]
EXPOSE 3300

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3300/api/health || exit 1

CMD ["node", "dist/cli/monomory.mjs", "app", "--host", "0.0.0.0", "--port", "3300"]
