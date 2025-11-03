FROM ubuntu:22.04 AS base

RUN apt-get update && apt-get install -y openssl libc-bin curl

FROM base
ARG APP_ENV=production
ENV APP_ENV=${APP_ENV}
RUN mkdir -p /tmp/prisma-engines
COPY packages/database/generatedClient/*.node /tmp/prisma-engines/
RUN mkdir -p /app
COPY apps/backend/dist/server /app/server
COPY apps/backend/dist/*.js /app/
COPY apps/backend/dist/*.js.map /app/
RUN chmod +x /app/server
CMD ["sh", "-c", "/app/server"]
EXPOSE 3000