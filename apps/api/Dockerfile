FROM node:22-alpine AS base
WORKDIR /app
RUN corepack enable

COPY . .

RUN pnpm install --frozen-lockfile=false

RUN pnpm --filter @openstream/api prisma generate
RUN pnpm --filter @openstream/shared build
RUN pnpm --filter @openstream/api build

EXPOSE 4000
CMD ["sh", "-lc", "pnpm --filter @openstream/api prisma migrate deploy && pnpm --filter @openstream/api start"]
