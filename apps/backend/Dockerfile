FROM ubuntu:22.04 AS base

RUN apt-get update && apt-get install -y curl bash sudo openssl libc-bin
RUN curl -1sLf 'https://dl.cloudsmith.io/public/infisical/infisical-cli/setup.deb.sh' | bash
RUN apt-get update && apt-get install -y infisical

FROM base
ARG NODE_ENV=production
ENV NODE_ENV=${NODE_ENV}
RUN mkdir -p /tmp/prisma-engines
COPY packages/database/generatedClient/*.node /tmp/prisma-engines/
RUN mkdir -p /app
COPY apps/backend/dist/server /app/server
RUN chmod +x /app/server
CMD ["sh", "-c", "export INFISICAL_TOKEN=$(infisical login --method=universal-auth --client-id=$INFISICAL_CLIENT_ID --client-secret=$INFISICAL_CLIENT_SECRET --silent --plain) && infisical run --env=prod --projectId=$INFISICAL_PROJECT_ID --token=$INFISICAL_TOKEN -- /app/server"]
EXPOSE 3000