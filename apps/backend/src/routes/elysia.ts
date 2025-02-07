import { Elysia, ElysiaConfig } from "elysia";
import { auth } from "@/auth";
import { db, redis } from "@/db";

export const createElysia = <BasePath extends string = "">(config: ElysiaConfig<BasePath>) =>
  new Elysia(config).decorate("db", db).decorate("redis", redis).decorate("auth", auth);
