import { Elysia } from "elysia";
import cors from "@elysiajs/cors";
import { edenPlugin } from "@ap0nia/eden-svelte-query/server";
import SuperJSON from "superjson";
import {
  captureException,
  close,
  extraErrorDataIntegration,
  prismaIntegration,
  redisIntegration,
} from "@sentry/bun";
import { db, redis } from "@/db";
import { log } from "@/log";
import { betterAuthView } from "@/auth";
import { env } from "@/env";
import { posthog } from "@/posthog";
import {
  teamHandle,
  teamMessageBoardPostHandle,
  memberHandle,
  teamMessageBoardPostCommentHandle,
  workspaceHandle,
  inviteHandle,
  onboardingHandle,
  orgHandle,
  messageHandle,
  searchHandle,
  peopleHandle,
} from "@/routes";
import { proxies } from "@/proxies";
import { sentryIntegration } from "posthog-node";
import { sentry } from "./sentry";
import { PrismaInstrumentation } from "@prisma/instrumentation";

const redisErrorHandler = (error: Error) => {
  captureException(error, {
    tags: {
      service: "redis",
    },
  });
  log.error(error, "Redis error");
};

export const app = new Elysia()
  .use(
    sentry({
      dsn: env.SENTRY_DSN,
      debug: true,
      tracesSampleRate: env.NODE_ENV === "production" ? 1.0 : 0.5,
      integrations: [
        prismaIntegration({
          prismaInstrumentation: new PrismaInstrumentation(),
        }),
        redisIntegration({
          cachePrefixes: [
            "reintersect::team",
            "reintersect::bauth",
            "reintersect::chat",
            "reintersect::invite",
            "reintersect::member",
            "reintersect",
          ],
        }),
        extraErrorDataIntegration(),
        sentryIntegration(posthog, {
          organization: env.SENTRY_ORG,
          projectId: parseInt(env.SENTRY_PROJECT_ID, 10),
        }),
      ],
      environment: env.NODE_ENV === "production" ? "production" : "development",
      release: env.GIT_VERSION_HASH,
      onFatalError: (error) => {
        log.error(error, "A Sentry error occurred");
      },
    })
  )
  .use(
    cors({
      origin:
        env.NODE_ENV === "production"
          ? /.*\.reintersect\.com$/
          : /http:\/\/(10\.3\.150\.142|localhost):(5|4)173/,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      credentials: true,
    })
  )
  .all("/auth/*", betterAuthView)
  .on("start", async () => {
    try {
      await db.$connect();
      redis.on("error", redisErrorHandler);
    } catch (e) {
      captureException(e);
      log.error(e, "Failed to connect to database or Redis");
      process.exit(1);
    }
  })
  .on("stop", async () => {
    try {
      redis.off("error", redisErrorHandler);
      await redis.quit();
      await db.$disconnect();
      await close(2000);
      await posthog.shutdown();
    } catch (e) {
      captureException(e);
      log.error(e, "Failed to disconnect from database or Redis");
      process.exit(1);
    }
  })
  .onError((error) => {
    captureException(error);
    log.error(error.error, "An error occurred");
    return new Response(error.toString());
  })
  .use(proxies)
  .use(edenPlugin({ batch: { endpoint: "/batch" }, transformer: SuperJSON }))
  .get("/healthz", async () => {
    try {
      await redis.ping();
      await db.$queryRaw`SELECT 1`;
      return "OK";
    } catch (e) {
      log.error({ e }, "Health check failed");
      return new Response("NOT OK", { status: 500 });
    }
  })
  // .get("/", ({ redirect }) => redirect("https://app.reintersect.com"))
  .use(teamHandle)
  .use(teamMessageBoardPostHandle)
  .use(teamMessageBoardPostCommentHandle)
  .use(memberHandle)
  .use(workspaceHandle)
  .use(inviteHandle)
  .use(onboardingHandle)
  .use(orgHandle)
  .use(messageHandle)
  .use(peopleHandle)
  .use(searchHandle);

export { type Auth } from "./auth";
export type App = typeof app;
