# Metafor server: Dropbox copies, Claude reading API, backups, push notifications, admin actions.
# Built from the repository root (Coolify: base directory "/", Dockerfile "/sync/Dockerfile")
# so that database changes in supabase/migrations ship with it and apply automatically.
FROM node:22-alpine
WORKDIR /app
COPY sync/package.json sync/package-lock.json ./
RUN npm ci --omit=dev
COPY sync/*.mjs ./
COPY supabase/migrations ./migrations
ENV PORT=3000
EXPOSE 3000
CMD ["node", "server.mjs"]
