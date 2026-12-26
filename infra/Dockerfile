FROM node:24-bookworm-slim
WORKDIR /workspace
RUN npm install --global pnpm@12.18.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json ./apps/web/
COPY services/auctions/package.json ./services/auctions/
COPY services/deals/package.json ./services/deals/
COPY services/mail-worker/package.json ./services/mail-worker/
COPY packages/api-client/package.json ./packages/api-client/
COPY packages/env/package.json ./packages/env/
COPY packages/event-contracts/package.json ./packages/event-contracts/
COPY packages/http/package.json ./packages/http/
COPY packages/messaging/package.json ./packages/messaging/
COPY packages/postgres/package.json ./packages/postgres/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store,sharing=locked \
    pnpm install --frozen-lockfile --store-dir=/pnpm/store

COPY . .
ARG APP
RUN pnpm --filter "$APP..." build
