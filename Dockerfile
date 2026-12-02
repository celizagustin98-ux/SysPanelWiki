# Nodara · imagen de producción (Node 22 + build de TanStack Start)
# Uso: docker compose up -d --build   (ver docs/INSTALACION.md)

# ── 1. Dependencias y build ─────────────────────────────────────────────
FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV CI=true
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG GIT_COMMIT=""
RUN npm run build \
 && if [ -n "$GIT_COMMIT" ]; then node -e "const f='build-info.json';const b=JSON.parse(require('fs').readFileSync(f));b.commit=process.argv[1];require('fs').writeFileSync(f,JSON.stringify(b,null,2))" "$GIT_COMMIT"; fi \
 && npm prune --omit=dev --no-audit --no-fund

# ── 2. Imagen final, solo lo necesario para correr ──────────────────────
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3090 \
    FILE_STORAGE_DIR=/data/storage \
    BACKUP_DIR_APP=/data/backups \
    ENABLE_WEB_UPDATES=false
WORKDIR /app
# Herramientas de PostgreSQL 16 (las de Debian son 15 y pg_dump no respalda un servidor más nuevo que él).
RUN apt-get update \
 && apt-get install -y --no-install-recommends tini ca-certificates curl \
 && install -d /usr/share/postgresql-common/pgdg \
 && curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc \
 && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] http://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client-16 \
 && apt-get purge -y curl && apt-get autoremove -y \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /data/storage /data/backups && chown -R node:node /data
COPY --from=build --chown=node:node /app/package.json /app/build-info.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/scripts ./scripts
COPY --from=build --chown=node:node /app/db ./db
COPY --from=build --chown=node:node /app/public ./public
COPY --chown=node:node deploy/docker/entrypoint.sh /usr/local/bin/nodara-entrypoint
RUN chmod +x /usr/local/bin/nodara-entrypoint
USER node
VOLUME ["/data/storage", "/data/backups"]
EXPOSE 3090
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3090)+'/api/system/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--", "nodara-entrypoint"]
CMD ["node", "scripts/serve.mjs"]
