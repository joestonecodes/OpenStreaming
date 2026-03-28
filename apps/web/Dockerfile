FROM node:22-alpine AS base
WORKDIR /app
RUN corepack enable

COPY . .

RUN pnpm install --frozen-lockfile=false

RUN pnpm --filter @openstream/web build

EXPOSE 3000
CMD ["pnpm", "--filter", "@openstream/web", "start"]
