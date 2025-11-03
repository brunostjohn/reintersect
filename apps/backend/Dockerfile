FROM node:20-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS build
COPY . /usr/src/app
WORKDIR /usr/src/app
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --prod --filter=@reintersect/backend
RUN pnpm deploy --filter=@reintersect/backend --prod /prod/backend

FROM oven/bun:1.3.1-debian AS base_runner
RUN apt-get update && apt-get install -y openssl libc-bin curl

FROM base_runner
COPY --from=build /prod/backend /prod/backend
WORKDIR /prod/backend
ARG APP_ENV=production
ENV APP_ENV=${APP_ENV}
RUN mkdir -p /tmp/prisma-engines
COPY packages/database/generatedClient/*.node /tmp/prisma-engines/
EXPOSE 3000
CMD ["bun", "run", "dist/server/index.js"]