FROM alpine:3.22.0

RUN apk add --no-cache curl bash sudo openssl
RUN curl -1sLf 'https://dl.cloudsmith.io/public/infisical/infisical-cli/setup.alpine.sh' | bash
RUN apk update && apk add infisical

ARG NODE_ENV=production
ENV NODE_ENV=${NODE_ENV}
RUN mkdir -p /app
COPY apps/backend/dist/server /app/server
RUN chmod +x /app/server
CMD ["sh", "-c", "export INFISICAL_TOKEN=$(infisical login --method=universal-auth --client-id=$INFISICAL_CLIENT_ID --client-secret=$INFISICAL_CLIENT_SECRET --silent --plain) && infisical run --env=prod --projectId=$INFISICAL_PROJECT_ID --token=$INFISICAL_TOKEN -- /app/server"]
EXPOSE 3000