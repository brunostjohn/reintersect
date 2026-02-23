FROM node:20-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
RUN corepack install -g pnpm@10.30.0+sha512.2b5753de015d480eeb88f5b5b61e0051f05b4301808a82ec8b840c9d2adf7748eb352c83f5c1593ca703ff1017295bc3fdd3119abb9686efc96b9fcb18200937
RUN curl -fsSL https://bun.com/install | bash -s "bun-v1.3.3"

FROM base AS deps
WORKDIR /usr/src/app
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches/ ./patches
RUN --mount=type=cache,id=s/147a5f76-0058-4800-9692-6e60b9f66dd7-/pnpm/store,target=/pnpm/store \
    pnpm fetch

FROM deps AS build
WORKDIR /usr/src/app
COPY . .
RUN --mount=type=cache,id=s/147a5f76-0058-4800-9692-6e60b9f66dd7-/pnpm/store,target=/pnpm/store \
    CI=true pnpm install --frozen-lockfile --offline -r
RUN --mount=type=cache,id=s/147a5f76-0058-4800-9692-6e60b9f66dd7-/pnpm/store,target=/pnpm/store \
    pnpm turbo run build --filter=@reintersect/backend
RUN --mount=type=cache,id=s/147a5f76-0058-4800-9692-6e60b9f66dd7-/pnpm/store,target=/pnpm/store \
    pnpm deploy --filter=@reintersect/backend --prod /prod/backend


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