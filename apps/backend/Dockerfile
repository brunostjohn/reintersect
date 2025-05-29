FROM node:22.14.0-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
COPY . /app
WORKDIR /app

FROM base AS build
COPY . /usr/src/app
WORKDIR /usr/src/app
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
RUN pnpm deploy --filter=backend --prod /app/backend

FROM oven/bun:alpine
RUN apk add openssl
WORKDIR /app/backend
COPY --from=build /app/backend /app/backend
COPY apps/backend/package.json .
COPY apps/backend/src src
COPY apps/backend/tsconfig.json .
RUN apk add --no-cache curl bash sudo
RUN curl -1sLf 'https://dl.cloudsmith.io/public/infisical/infisical-cli/setup.alpine.sh' | bash
RUN apk update && apk add infisical
ARG NODE_ENV=production
ENV NODE_ENV=${NODE_ENV}
ARG GIT_VERSION_HASH=unspecified
ENV GIT_VERSION_HASH=${GIT_VERSION_HASH}
CMD ["sh", "-c", "export INFISICAL_TOKEN=$(infisical login --method=universal-auth --client-id=$INFISICAL_CLIENT_ID --client-secret=$INFISICAL_CLIENT_SECRET --silent --plain) && infisical run --env=prod --projectId=$INFISICAL_PROJECT_ID --token=$INFISICAL_TOKEN -- bun src/index.ts"]
EXPOSE 3000