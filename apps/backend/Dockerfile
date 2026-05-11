FROM gcr.io/distroless/cc

ARG TARGETARCH
COPY apps/backend/app-dist/linux-${TARGETARCH}/backend /prod/backend/backend
WORKDIR /prod/backend
ARG APP_ENV=production
ENV APP_ENV=${APP_ENV}
EXPOSE 3000
CMD ["/prod/backend/backend"]
