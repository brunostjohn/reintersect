import { PrismaService } from "@reintersect/database";
import { Resend } from "@reintersect/effect/services";
import { dev, shareUrl } from "@reintersect/effect/utils";
import { signInLink } from "@reintersect/effect/workspaceAccess";
import { createYoureInEmail } from "@reintersect/emails";
import { Clock, Effect, Option, Schema } from "effect";
import { emailSender, renderedEmail } from "#lib/email";
import { createJob, withExternalServiceResilience } from "#lib/jobs/index";
import { WaitlistStreamScheduling } from "#services/waitlistStreamScheduling";

const SENDER_USER_SELECT = {
  id: true,
  name: true,
  firstName: true,
  lastName: true,
  image: true,
  imageTransformedAt: true,
} as const;

const youreInSender = Effect.fn("SendYoureInEmailJob.sender")(function* (
  senderEmail: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const user = yield* Effect.transposeMapOption(senderEmail, (email) =>
    db.user.findFirst({
      where: { email: { equals: email.trim(), mode: "insensitive" } },
      select: SENDER_USER_SELECT,
    }),
  );

  return yield* Effect.transposeMapOption(Option.flatMap(user, Option.fromNullable), (sender) =>
    emailSender({ id: sender.id, user: sender }),
  );
});

export const SendYoureInEmail = createJob({
  id: "send-youre-in-email",
  payload: Schema.Struct({
    email: Schema.String,
    senderEmail: Schema.optional(Schema.String),
  }),
  run: Effect.fn("SendYoureInEmailJob.run")(function* ({ email, senderEmail }) {
    if (dev) {
      yield* Effect.logDebug("Skipping You're in email delivery in local development");
      return;
    }

    const db = yield* PrismaService;
    const resend = yield* Resend;
    const streamScheduling = yield* WaitlistStreamScheduling;

    const waitlist = yield* db.waitlist
      .findUnique({
        where: { email: email.toLowerCase() },
        select: { id: true, accepted: true, name: true, user: { select: { name: true } } },
      })
      .pipe(Effect.map(Option.fromNullable), Effect.map(Option.filter(({ accepted }) => accepted)));

    if (Option.isNone(waitlist)) {
      return yield* Effect.logWarning(
        "Skipped the You're in email because the waitlist row is missing or not approved",
      );
    }

    const { id: waitlistId, name, user } = waitlist.value;
    const sender = yield* youreInSender(Option.fromNullable(senderEmail));
    const message = yield* renderedEmail({
      from: "Reintersect <hello@reintersect.com>",
      to: email,
      subject: "You're in on Reintersect",
      react: createYoureInEmail({
        url: signInLink(email),
        name: name ?? user?.name ?? undefined,
        sender: Option.getOrUndefined(sender),
        assetOrigin: shareUrl,
      }),
    });

    yield* resend.emails.send(message).pipe(
      withExternalServiceResilience("Failed to send You're in email", { waitlistId }),
      Effect.tap(() => Effect.log("You're in email sent", { waitlistId })),
    );

    const sentAt = new Date(yield* Clock.currentTimeMillis);

    yield* db.waitlist.update({ where: { id: waitlistId }, data: { youreInSentAt: sentAt } });
    yield* streamScheduling.scheduleEvent(
      { waitlistId, event: { _tag: "youre_in_sent" } },
      `waitlist:${waitlistId}:youre_in_sent:${sentAt.getTime()}`,
    );
  }),
});
