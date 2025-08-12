import { defineConfig } from "@trigger.dev/sdk/v3";
import { syncEnvVars } from "@trigger.dev/build/extensions/core";
import { InfisicalSDK } from "@infisical/sdk";
import { PrismaInstrumentation } from "@prisma/instrumentation";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { PinoInstrumentation } from "@opentelemetry/instrumentation-pino";
import * as Sentry from "@sentry/node";
import { esbuildPlugin } from "@trigger.dev/build/extensions";
import { sentryEsbuildPlugin } from "@sentry/esbuild-plugin";
import { prismaExtension } from "@trigger.dev/build/extensions/prisma";

const appendIf = <T>(condition: boolean, ...args: T[]) => {
  if (condition) {
    return args;
  }
  return [];
};

export default defineConfig({
  project: "proj_mrztfywdaadpfqwzqbwn",
  runtime: "node",
  logLevel: "log",
  maxDuration: 3600,
  retries: {
    enabledInDev: true,
    default: {
      maxAttempts: 3,
      minTimeoutInMs: 1000,
      maxTimeoutInMs: 10000,
      factor: 2,
      randomize: true,
    },
  },
  dirs: ["./src/trigger"],
  init: async () => {
    Sentry.init({
      dsn: "https://f3f41eea0f78fac24d7d65da62b11162@o4508829613686784.ingest.de.sentry.io/4509559456792656",
      defaultIntegrations: false,
      environment: process.env.NODE_ENV === "production" ? "production" : "development",
    });
  },
  onFailure: async (payload, error, { ctx }) => {
    Sentry.captureException(error, {
      extra: {
        payload,
        ctx,
      },
    });
  },
  build: {
    extensions: [
      syncEnvVars(async (ctx) => {
        const client = new InfisicalSDK();

        client.auth().accessToken(process.env.INFISICAL_TOKEN!);

        const { secrets } = await client.secrets().listSecrets({
          environment: ctx.environment,

          projectId: process.env.INFISICAL_PROJECT_ID!,
        });

        return [
          ...secrets.map((secret) => ({
            name: secret.secretKey,
            value: secret.secretValue,
          })),
        ];
      }),
      prismaExtension({
        version: "6.7.0",
        schema: "../../packages/database/prisma/schema.prisma",
        directUrlEnvVarName: "DATABASE_URL",
        typedSql: true,
        clientGenerator: "client",
      }),
      ...appendIf(
        process.env.NODE_ENV === "production",
        esbuildPlugin(
          sentryEsbuildPlugin({
            org: "reintersect",
            project: "background-tasks",
            authToken: process.env.SENTRY_AUTH_TOKEN,
          }),
          { placement: "last", target: "deploy" }
        )
      ),
    ],
  },
  instrumentations: [
    new PrismaInstrumentation(),
    new IORedisInstrumentation(),
    new PinoInstrumentation(),
  ],
});
