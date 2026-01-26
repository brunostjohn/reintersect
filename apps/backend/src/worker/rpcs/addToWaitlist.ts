import { makeRpc } from "@/worker/retoolRpc";
import { Schema, Effect } from "effect";
import { PrismaService } from "@reintersect/database";

export const AddToWaitlist = makeRpc({
  name: "AddToWaitlist",
  payload: Schema.Struct({
    email: Schema.propertySignature(Schema.String).annotations({
      title: "email",
      description: "The email of the user to add to the waitlist",
    }),
  }).pipe(Schema.asSchema),
  run: Effect.fn("addToWaitlist")(function* ({ email }) {
    const db = yield* PrismaService;

    const waitlist = yield* db.waitlist.create({
      data: {
        email,
      },
    });

    yield* Effect.log(`Added ${email} to waitlist`, { waitlist });

    return waitlist;
  }),
});
