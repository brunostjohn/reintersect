/// <reference types="@redis/client" />
/// <reference types="redis" />
/// <reference types="@redis/json" />
/// <reference types="@redis/search" />
/// <reference types="@redis/time-series" />
/// <reference types="@redis/bloom" />

import Redis from "ioredis";
import { env } from "@/env";
import { log } from "@/log";

export const redis = new Redis(env.REDIS_URL);

redis.on("error", (e) => log.error("Redis error", { error: e }));

redis.connect().catch((e) => log.error("Redis connection error", { error: e }));

process.on("SIGINT", () => {
  redis.quit();
});

process.on("SIGTERM", () => {
  redis.quit();
});
