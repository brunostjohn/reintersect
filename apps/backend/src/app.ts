import { Elysia } from "elysia";
import { sentry } from "elysiajs-sentry";
import swagger from "@elysiajs/swagger";
import { captureException, close } from "@sentry/bun";
import cors from "@elysiajs/cors";
import { edenPlugin } from "@ap0nia/eden-svelte-query/server";
import SuperJSON from "superjson";
import { db, redis } from "@/db";
import { log } from "@/log";
import { betterAuthView } from "@/auth";
import { env } from "@/env";
import { posthog } from "./posthog";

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
  .use(edenPlugin({ batch: { endpoint: "/batch" }, transformer: SuperJSON }))
  .use(
    cors({
      origin: env.NODE_ENV === "production" ? /.*\.reintersect\.com$/ : "*",
    })
  )
  .use(swagger())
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
    log.error(error, "An error occurred");
  })
  .all("/auth/*", betterAuthView)
  .get("/healthz", () => "OK");

export type App = typeof app;
export { type Auth } from "./auth";
