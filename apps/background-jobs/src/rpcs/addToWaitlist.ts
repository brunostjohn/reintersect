import { PrismaService } from "@reintersect/database";
import { Effect, Schema } from "effect";
import { makeRpc } from "@/retoolRpc/make";

export const AddToWaitlist = makeRpc({
  name: "AddToWaitlist",
  payload: Schema.Struct({
    email: Schema.propertySignature(Schema.String).annotations({
      title: "email",
      description: "The email of the user to add to the waitlist",
    }),
  }).pipe(Schema.asSchema),
  run: Effect.fn("addToWaitlist")(function* ({ email: rawEmail }) {
    const email = rawEmail.toLowerCase();
    const db = yield* PrismaService;
    yield* Effect.annotateCurrentSpan({ email });

    const existingUser = yield* db.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      yield* Effect.annotateCurrentSpan({ action: "user_exists" });
      return {
        success: false,
        message: "An account with this email already exists.",
        waitlist: null,
      };
    }

    const existingWaitlist = yield* db.waitlist.findFirst({
      where: { email },
    });

    if (existingWaitlist) {
      yield* Effect.annotateCurrentSpan({ action: "already_in_waitlist" });
      return {
        success: false,
        message: "This email is already on the waitlist.",
        waitlist: existingWaitlist,
      };
    }

    const waitlist = yield* db.waitlist.create({
      data: {
        email,
      },
    });

    yield* Effect.log(`Added ${email} to waitlist`, { waitlist });

    return {
      success: true,
      message: undefined,
      waitlist,
    };
  }),
});
