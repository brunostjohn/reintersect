import { Elysia } from "elysia";
import cors from "@elysiajs/cors";
import { edenPlugin } from "@ap0nia/eden-svelte-query/server";
import SuperJSON from "superjson";
import { captureException, close } from "@sentry/bun";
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
import { sentry } from "./sentry";
import { dev } from "./utils";

const redisErrorHandler = (error: Error) => {
  captureException(error, {
    tags: {
      service: "redis",
    },
  });
  log.error(error, "Redis error");
};

export const app = new Elysia()
  .use(sentry())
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
  .all("/auth/*", betterAuthView, { parse: () => 1 })
  .on("start", async function start() {
    try {
      await db.$connect();
      redis.on("error", redisErrorHandler);

      log.info(
        { redisUrl: env.REDIS_URL, redisHost: env.REDIS_HOST, redisPort: env.REDIS_PORT, dev },
        "Starting up with"
      );
    } catch (e) {
      captureException(e);
      log.error(e, "Failed to connect to database or Redis");
      process.exit(1);
    }
  })
  .on("stop", async function stop() {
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
  .onError(function handleError(error) {
    if (error.code === "NOT_FOUND") {
      return new Response("Not Found", { status: 404 });
    }

    log.error(error, "An error occurred");
    captureException(error);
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
