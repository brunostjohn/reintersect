import { Elysia } from "elysia";
import { sentry } from "elysiajs-sentry";
import swagger from "@elysiajs/swagger";
import cors from "@elysiajs/cors";
import { edenPlugin } from "@ap0nia/eden-svelte-query/server";
import SuperJSON from "superjson";
import {
  extraErrorDataIntegration,
  prismaIntegration,
  redisIntegration,
  captureException,
  close,
} from "@sentry/bun";
import { sentryIntegration } from "posthog-node";
import { db, redis } from "@/db";
import { log } from "@/log";
import { betterAuthView } from "@/auth";
import { env } from "@/env";
import { posthog } from "./posthog";
import { teamHandle } from "./routes";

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
    cors({
      origin:
        env.NODE_ENV === "production" ? /.*\.reintersect\.com$/ : /http:\/\/localhost:(5|4)173/,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    })
  )
  .all("/auth/*", betterAuthView)
  .use(edenPlugin({ batch: { endpoint: "/batch" }, transformer: SuperJSON }))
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
  .get("/healthz", () => "OK")
  // .get("/", ({ redirect }) => redirect("https://app.reintersect.com"))
  .use(teamHandle);

export { type Auth } from "./auth";
export type App = typeof app;
