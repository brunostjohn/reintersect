FROM oven/bun:1.3.1-debian AS base_runner
RUN apt-get update && apt-get install -y openssl libc-bin curl
RUN bun add -g mcp-use

FROM base_runner
COPY apps/mcp/deploy /prod/mcp
RUN rm -rf /prod/mcp/tsconfig.json
COPY apps/mcp/tsconfig.prod.json /prod/mcp/tsconfig.json
WORKDIR /prod/mcp
ARG APP_ENV=production
ENV APP_ENV=${APP_ENV}
EXPOSE 4000
CMD ["bun", "run", "--bun", "start"]