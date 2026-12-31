FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force \
 && mkdir -p private backups recovery && chown node:node private backups recovery && chmod 700 private backups recovery
COPY server.js operations.js reports.js services.js results.js payments.js notifications.js backup.js ./
COPY public ./public
COPY dist/ ./dist/
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 BACKUP_DIR=/app/backups BACKUP_KEY_FILE=/app/recovery/backup.key
USER node
CMD ["node","server.js"]
