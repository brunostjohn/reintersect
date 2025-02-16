import { Elysia, ElysiaConfig } from "elysia";
import { auth } from "@/auth";
import { db, redis } from "@/db";
import { posthog } from "@/posthog";

export const createElysia = <BasePath extends string = "">(config: ElysiaConfig<BasePath>) =>
  new Elysia(config)
    .decorate("db", db)
    .decorate("redis", redis)
    .decorate("auth", auth)
    .decorate("posthog", posthog);
