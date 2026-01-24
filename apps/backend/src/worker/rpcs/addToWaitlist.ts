import { makeRpc } from "@/worker/retoolRpc";
import { Schema, Effect } from "effect";

export const AddToWaitlist = makeRpc({
  name: "AddToWaitlist",
  payload: Schema.Struct({
    email: Schema.propertySignature(Schema.String).annotations({
      title: "email",
      description: "The email of the user to add to the waitlist",
    }),
  }).pipe(Schema.asSchema),
  run: Effect.fn("addToWaitlist")(function* ({ email }) {
    yield* Effect.log(`Adding ${email} to waitlist`);
  }),
});
