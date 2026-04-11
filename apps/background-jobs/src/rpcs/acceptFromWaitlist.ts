import { PrismaService } from "@reintersect/database";
import { Effect, Schema } from "effect";
import { makeRpc } from "@/retoolRpc/make";

export const AcceptFromWaitlist = makeRpc({
  name: "AcceptFromWaitlist",
  payload: Schema.Struct({
    email: Schema.propertySignature(Schema.String).annotations({
      title: "email",
      description: "The email of the waitlist entry to accept",
    }),
  }).pipe(Schema.asSchema),
  run: Effect.fn("acceptFromWaitlist")(function* ({ email: rawEmail }) {
    const email = rawEmail.toLowerCase();
    const db = yield* PrismaService;
    yield* Effect.annotateCurrentSpan({ email });

    const existingWaitlist = yield* db.waitlist.findFirst({
      where: { email },
    });

    if (!existingWaitlist) {
      yield* Effect.annotateCurrentSpan({ action: "not_found" });
      return {
        success: false,
        message: "No waitlist entry found for this email.",
        waitlist: null,
      };
    }

    if (existingWaitlist.accepted) {
      yield* Effect.annotateCurrentSpan({ action: "already_accepted" });
      return {
        success: true,
        message: "This waitlist entry has already been accepted.",
        waitlist: existingWaitlist,
      };
    }

    const updatedWaitlist = yield* db.waitlist.update({
      where: { id: existingWaitlist.id },
      data: {
        accepted: true,
        acceptedAt: new Date(),
        updatedAt: new Date(),
      },
    });

    yield* Effect.annotateCurrentSpan({
      action: "accepted",
      waitlistId: updatedWaitlist.id,
      email,
    });

    return {
      success: true,
      message: undefined,
      waitlist: updatedWaitlist,
    };
  }),
});
