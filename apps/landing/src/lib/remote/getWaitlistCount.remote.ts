import { PrismaService } from "@reintersect/database";
import { Effect, Schema } from "effect";
import { effectQuery } from "$lib/remote/lib";

export const getWaitlistCount = effectQuery(
  Schema.Void,
  Effect.fn("getWaitlistCount")(function* () {
    const db = yield* PrismaService;

    const count = yield* db.waitlist.count({});

    return count + 407;
  }),
);
