FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts --no-fund --no-audit
COPY server ./server
COPY src ./src
COPY docs/contract-v2/batch-v2.0.0.schema.json ./docs/contract-v2/
RUN npm run server:build
FROM build AS verify
COPY scripts/e2e ./scripts/e2e
COPY examples ./examples
COPY public/sdk/idp.mjs ./public/sdk/
COPY public/api-docs/openapi.json ./public/api-docs/
CMD ["node","--test","server/api.test.mjs","server/sdk.test.mjs","server/openapi.test.mjs"]
FROM build AS deps
RUN npm prune --omit=dev --ignore-scripts --no-fund --no-audit
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production IDP_STORE=/data IDP_PORT=8787
RUN mkdir /data && chown node:node /data
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/server/.build ./server/.build
COPY server/api.mjs server/webhook.mjs server/config.mjs server/connector.mjs server/erp.mjs server/erp.mapping.json server/jobs.mjs server/policy.mjs server/runner.mjs server/start.mjs ./server/
USER node
CMD ["node","server/start.mjs","--container"]
