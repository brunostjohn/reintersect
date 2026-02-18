import { PrismaService } from "@reintersect/database";
import { Resend } from "@reintersect/effect-services";
// import { checkBotId as checkBotId__vercel } from "botid/server";
import { Effect, Option, Schema } from "effect";
import { getWaitlistCount } from "$lib/remote/getWaitlistCount.remote";
import { effectForm } from "$lib/remote/lib";
import { PUBLIC_RESEND_SEGMENT_ID } from "$env/static/public";

// class CheckBotIdError extends Schema.TaggedError<CheckBotIdError>("CheckBotIdError")(
//   "CheckBotIdError",
//   {
//     message: Schema.String,
//     originalError: Schema.optional(Schema.Any),
//   },
// ) {}

// const checkBotId = Effect.tryPromise({
//   try: async () => checkBotId__vercel(),
//   catch: (e) => new CheckBotIdError({ message: "Failed to check bot id", originalError: e }),
// }).pipe(Effect.withSpan("checkBotId"));

export const addToWaitlist = effectForm(
  Schema.Struct({ email: Schema.String }),
  Effect.fn("addToWaitlist")(function* ({ email }) {
    const resend = yield* Resend;
    const db = yield* PrismaService;

    return yield* Effect.fail(new Error("Not implemented"));

    // yield* checkBotId;

    yield* resend.contacts.create({
      email,
      segments: [{ id: PUBLIC_RESEND_SEGMENT_ID }],
    });

    const existingWaitlist = yield* db.waitlist
      .findFirst({
        where: { email },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isSome(existingWaitlist)) {
      return { success: true };
    }

    yield* db.waitlist.create({
      data: {
        email,
      },
    });

    yield* Effect.promise(() => getWaitlistCount().refresh());

    return { success: true };
  }),
);
