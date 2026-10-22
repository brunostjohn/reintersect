import { BackgroundJobs } from "@reintersect/background-jobs/services/backgroundJobs";
import { PrismaService } from "@reintersect/database";
import { Resend } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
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
        select: { id: true },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(existingWaitlist)) {
      const waitlist = yield* db.waitlist.create({
        data: {
          email,
        },
        select: { id: true },
      });

      yield* schedule("post-waitlist-stream-event", {
        payload: { waitlistId: waitlist.id, event: { _tag: "joined", via: "landing" } },
        idempotencyKey: `waitlist:${waitlist.id}:joined:1`,
      }).pipe(
        logAndIgnoreFailure({
          label: "Failed to schedule a waitlist stream event",
          context: { waitlistId: waitlist.id, event: "joined" },
        }),
      );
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
