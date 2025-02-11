import { Elysia } from "elysia";
import swagger from "@elysiajs/swagger";
import cors from "@elysiajs/cors";
import { db, redis } from "@/db";
import { log } from "@/log";
import { betterAuthView } from "@/auth";

const redisErrorHandler = (error: Error) => {
  log.error(error, "Redis error");
};

export const app = new Elysia()
  .use(cors())
  .use(swagger())
  .on("start", async () => {
    try {
      await redis.connect();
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
  .get("/", () => "Hello Elysia");

export type App = typeof app;
export { type Auth } from "./auth";
