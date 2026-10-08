import type { EmailRequest, LetSomeoneInRequest } from "./schemas";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { WaitlistStreamScheduling } from "#services/waitlistStreamScheduling";
import { ENTRY_SELECT, toEntry } from "./entries";
import { WaitlistNotApproved, WaitlistNotFound } from "./errors";

interface QueueYoureInEmailOptions {
  readonly waitlistId: string;
  readonly email: string;
  readonly caller: string;
}

const queueYoureInEmail = Effect.fn("waitlist.queueYoureInEmail")(function* ({
  waitlistId,
  email,
  caller,
}: QueueYoureInEmailOptions) {
  const schedule = yield* BackgroundJobs;

  const queuedAt = yield* Clock.currentTimeMillis;
  yield* schedule("send-youre-in-email", {
    payload: { email, senderEmail: caller },
    idempotencyKey: `waitlist:${waitlistId}:youre-in:${queuedAt}`,
  });
});

const unclaimedUserId = Effect.fn("waitlist.unclaimedUserId")(function* (email: string) {
  const db = yield* PrismaService;

  const user = yield* db.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, waitlist: { is: null } },
    select: { id: true },
  });
  return user?.id;
});

interface LetSomeoneInOptions extends LetSomeoneInRequest {
  readonly caller: string;
}

export const letSomeoneIn = Effect.fn("waitlist.letSomeoneIn")(function* ({
  email,
  name,
  sendEmail,
  caller,
}: LetSomeoneInOptions) {
  const db = yield* PrismaService;
  const streams = yield* WaitlistStreamScheduling;

  const approval = {
    accepted: true,
    acceptedAt: new Date(yield* Clock.currentTimeMillis),
    approvedVia: "retool",
    approvedBy: caller,
  } as const;
  const existing = yield* db.waitlist.findUnique({ where: { email } });
  const row = yield* Option.match(Option.fromNullable(existing), {
    onNone: () =>
      unclaimedUserId(email).pipe(
        Effect.flatMap((userId) =>
          db.waitlist.create({
            data: { email, name, userId, source: "retool", ...approval },
            select: ENTRY_SELECT,
          }),
        ),
      ),
    onSome: (current) =>
      db.waitlist.update({
        where: { id: current.id },
        data: { name: current.name ?? name, ...(current.accepted ? {} : approval) },
        select: ENTRY_SELECT,
      }),
  });

  yield* Option.match(
    Option.filter(Option.fromNullable(row.acceptedAt), () => row.approvedVia === "retool"),
    {
      onNone: () => Effect.void,
      onSome: (acceptedAt) =>
        streams.scheduleEvent(
          {
            waitlistId: row.id,
            event: { _tag: "approved", via: "retool", approvedBy: row.approvedBy ?? caller },
          },
          `waitlist:${row.id}:approved:${acceptedAt.getTime()}`,
        ),
    },
  );
  yield* queueYoureInEmail({ waitlistId: row.id, email, caller }).pipe(
    Effect.when(() => sendEmail),
  );

  return toEntry(row);
});

interface CallerEmailOptions {
  readonly email: string;
  readonly caller: string;
}

export const sendYoureInEmail = Effect.fn("waitlist.sendYoureInEmail")(function* ({
  email,
  caller,
}: CallerEmailOptions) {
  const db = yield* PrismaService;

  const row = yield* db.waitlist
    .findUnique({ where: { email }, select: { id: true, accepted: true } })
    .pipe(
      Effect.flatMap((found) =>
        Option.filter(Option.fromNullable(found), ({ accepted }) => accepted),
      ),
      Effect.catchTag(
        "NoSuchElementException",
        () =>
          new WaitlistNotApproved({ message: "This email is not approved. Let them in first." }),
      ),
    );
  yield* queueYoureInEmail({ waitlistId: row.id, email, caller });

  return { queued: true as const };
});

export const revokeAccess = Effect.fn("waitlist.revokeAccess")(function* ({ email }: EmailRequest) {
  const db = yield* PrismaService;

  const row = yield* db.waitlist
    .update({
      where: { email },
      data: {
        accepted: false,
        acceptedAt: null,
        approvedVia: null,
        approvedBy: null,
        inviteCodeId: null,
      },
      select: ENTRY_SELECT,
    })
    .pipe(
      Effect.catchTag(
        "PrismaRecordNotFoundError",
        () => new WaitlistNotFound({ message: "No waitlist entry for this email." }),
      ),
    );

  return toEntry(row);
});
