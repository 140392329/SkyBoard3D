ARG NODE_IMAGE=node:22-alpine
FROM ${NODE_IMAGE}
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/protocol/package.json packages/protocol/package.json
COPY packages/rules/package.json packages/rules/package.json
RUN npm ci --no-audit --no-fund
COPY apps/server apps/server
COPY packages packages
COPY apps/web/dist apps/web/dist
ENV NODE_ENV=production SKYBOARD_HOST=0.0.0.0 PORT=3001
USER node
EXPOSE 3001
CMD ["node", "--import", "tsx", "apps/server/src/index.ts"]
