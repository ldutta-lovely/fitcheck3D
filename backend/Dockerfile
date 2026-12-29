FROM node:22-alpine

WORKDIR /app/backend

ENV NODE_ENV=production
ENV PORT=4000

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY migrations ./migrations
COPY data ./data
COPY src ./src

RUN mkdir -p /app/backend/storage/tryon /app/backend/backups \
  && chown -R node:node /app/backend

USER node

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/api/health/ready').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
