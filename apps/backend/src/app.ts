import { Elysia } from "elysia";
import swagger from "@elysiajs/swagger";
import cors from "@elysiajs/cors";
import { db, redis } from "@/db";
import { log } from "@/log";
import { betterAuthView } from "@/auth";
import { env } from "@/env";

const redisErrorHandler = (error: Error) => {
  log.error(error, "Redis error");
};

export const app = new Elysia()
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
      log.error(e, "Failed to connect to database or Redis");
      process.exit(1);
    }
  })
  .on("stop", async () => {
    try {
      redis.off("error", redisErrorHandler);
      await redis.quit();
      await db.$disconnect();
    } catch (e) {
      log.error(e, "Failed to disconnect from database or Redis");
      process.exit(1);
    }
  })
  .onError((error) => {
    log.error(error, "An error occurred");
  })
  .all("/api/auth/*", betterAuthView)
  .get("/healthz", () => "OK");

export type App = typeof app;
export { type Auth } from "./auth";
