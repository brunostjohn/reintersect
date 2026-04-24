FROM oven/bun:1.3.13-debian AS base_runner
RUN apt-get update && apt-get install -y openssl libc-bin curl

FROM base_runner
COPY apps/backend/deploy /prod/backend
WORKDIR /prod/backend
ARG APP_ENV=production
ENV APP_ENV=${APP_ENV}
EXPOSE 3000
CMD ["bun", "run", "/prod/backend/app-dist/index.js"]