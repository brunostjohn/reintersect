FROM oven/bun:1.3.13-debian AS base_runner
RUN apt-get update && apt-get install -y openssl libc-bin curl

FROM base_runner
COPY apps/connect/deploy /prod/connect
WORKDIR /prod/connect
ARG APP_ENV=production
ENV APP_ENV=${APP_ENV}
EXPOSE 3002
CMD ["bun", "run", "/prod/connect/app-dist/index.js"]
