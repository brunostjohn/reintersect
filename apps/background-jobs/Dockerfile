FROM oven/bun:1.3.13-debian AS base_runner
RUN apt-get update && apt-get install -y openssl libc-bin curl

FROM base_runner
COPY apps/background-jobs/deploy /prod/background-jobs
WORKDIR /prod/background-jobs
ARG APP_ENV=production
ENV APP_ENV=${APP_ENV}
EXPOSE 3001
CMD ["bun", "run", "/prod/background-jobs/app-dist/index.js"]