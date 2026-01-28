import { makeRpc } from "@/worker/retoolRpc";
import { Schema, Effect } from "effect";
import { PrismaService } from "@reintersect/database";

export const GetWaitlist = makeRpc({
  name: "GetWaitlist",
  payload: Schema.Struct({
    limit: Schema.propertySignature(Schema.Number).annotations({
      title: "limit",
      description: "The number of items to return",
    }),
    offset: Schema.propertySignature(Schema.Number).annotations({
      title: "offset",
      description: "The number of items to skip",
    }),
  }).pipe(Schema.asSchema),
  run: Effect.fn("getWaitlist")(function* ({ limit, offset }) {
    const db = yield* PrismaService;

    const waitlist = yield* db.waitlist.findMany({
      orderBy: {
        createdAt: "desc",
      },
      take: limit,
      skip: offset * limit,
    });

    return waitlist;
  }),
});
