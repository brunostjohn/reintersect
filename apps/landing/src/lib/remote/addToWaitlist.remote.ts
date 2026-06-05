import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { Resend } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { getWaitlistCount } from "$lib/remote/getWaitlistCount.remote";
import { effectForm } from "$lib/remote/lib";
import { PUBLIC_RESEND_SEGMENT_ID } from "$env/static/public";

export const addToWaitlist = effectForm(
  Schema.Struct({ email: Schema.String }),
  Effect.fn("addToWaitlist")(function* ({ email: rawEmail }) {
    const email = rawEmail.toLowerCase();
    const resend = yield* Resend;
    const db = yield* PrismaService;
    const schedule = yield* BackgroundJobs;

    yield* resend.contacts.create({
      email,
      segments: [{ id: PUBLIC_RESEND_SEGMENT_ID }],
    });

    const existingWaitlist = yield* db.waitlist
      .findFirst({
        where: { email },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(existingWaitlist)) {
      yield* db.waitlist.create({
        data: {
          email,
        },
      });
    }

    yield* schedule("add-waitlist-contact-to-attio-and-loops", {
      payload: {
        email,
      },
      idempotencyKey: `waitlist-${email}`,
    });

    if (Option.isNone(existingWaitlist)) {
      yield* Effect.promise(() => getWaitlistCount().refresh());
    }

    return { success: true };
  }),
);
