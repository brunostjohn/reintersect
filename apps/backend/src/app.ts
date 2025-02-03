import { Elysia } from "elysia";
import swagger from "@elysiajs/swagger";
import cors from "@elysiajs/cors";
import { db, redis } from "@/db";
import { log } from "@/log";
import { betterAuthView } from "@/auth";

export const app = new Elysia()
  .use(cors())
  .use(swagger())
  .on("start", async () => {
    try {
      await redis.connect();
      await db.$connect();
    } catch (e) {
      log.error(e, "Failed to connect to database or Redis");
      process.exit(1);
    }
  })
  .on("stop", async () => {
    try {
      await redis.quit();
      await db.$disconnect();
    } catch (e) {
      log.error(e, "Failed to disconnect from database or Redis");
      process.exit(1);
    }
  })
  .decorate("db", db)
  .decorate("redis", redis)
  .all("/auth/*", betterAuthView)
  .get("/", () => "Hello Elysia");

export type App = typeof app;
