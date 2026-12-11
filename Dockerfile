# VIDNIMATOR — full-stack deployment (Express API + built React client).
# Build produces ./dist via Vite; the runtime serves it with Express and
# runs the API (SQLite + FFmpeg export) from the same process.
# Works on any container host (Wasmer Edge via Dockerfile, Fly.io, Render,
# Railway, a plain VPS with Docker, ...). The host must attach a writable
# volume at /app/data to persist data/vidnimator.db, data/admin.json and
# uploaded media between deploys.

# syntax=docker/dockerfile:1

# ---- build stage: install everything and build the client -----------------
FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---- runtime stage: production deps only ----------------------------------
FROM node:24-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist
COPY --from=build /app/client/public ./client/public
COPY server ./server
COPY scripts ./scripts

RUN mkdir -p data/media data/exports

EXPOSE 8080

# Express itself is the health surface: /api/home returns the project feed.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT:-8080}/api/home >/dev/null 2>&1 || exit 1

CMD ["node", "server/index.js"]
