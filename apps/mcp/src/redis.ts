/// <reference types="@redis/client" />
/// <reference types="redis" />
/// <reference types="@redis/json" />
/// <reference types="@redis/search" />
/// <reference types="@redis/time-series" />
/// <reference types="@redis/bloom" />

import { createClient } from "redis";
import { env } from "@/env";
import { log } from "@/log";

export const redis = await createClient({ url: env.REDIS_URL })
  .on("error", (e) => log.error({ error: e }, "Redis error"))
  .connect();

process.on("SIGINT", () => {
  redis.quit();
});

process.on("SIGTERM", () => {
  redis.quit();
});
