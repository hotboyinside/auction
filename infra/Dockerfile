FROM node:24-bookworm-slim
WORKDIR /workspace
RUN npm install --global pnpm@12.18.0
COPY . .
RUN pnpm install --frozen-lockfile
ARG APP
RUN pnpm --filter "$APP..." build
