FROM gcr.io/distroless/cc

ARG TARGETARCH
COPY apps/background-jobs/app-dist/linux-${TARGETARCH}/background-jobs /prod/background-jobs/background-jobs
COPY apps/background-jobs/app-dist/runtime/linux-${TARGETARCH}/node_modules /prod/background-jobs/node_modules
WORKDIR /prod/background-jobs
ARG APP_ENV=production
ENV APP_ENV=${APP_ENV}
EXPOSE 3001
CMD ["/prod/background-jobs/background-jobs"]
