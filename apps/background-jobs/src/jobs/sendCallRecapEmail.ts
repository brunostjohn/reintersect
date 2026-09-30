import { PrismaService } from "@reintersect/database";
import { CALL_RECAP_TTL, forgetPublicRecapToken, warmPublicRecap } from "@reintersect/effect/calls";
import { Resend } from "@reintersect/effect/services";
import { dev, logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Option, Schema } from "effect";
import {
  CALL_RECAP_INVITE_INCLUDE,
  type LoadedRecapInvite,
  prepareCallRecapEmail,
} from "#calls/recapEmail";
import { CallScheduling } from "#calls/scheduling";
import { renderedEmail } from "#lib/email";
import { createJob, withExternalServiceResilience } from "#lib/jobs/index";

const RECAP_EXPIRY_REVALIDATION_MARGIN = Duration.minutes(1);

interface RecapSkipReasonOptions {
  readonly invite: LoadedRecapInvite;
  readonly recapEmailsToGuests: boolean;
  readonly manual: boolean;
}

const recapSkipReason = ({ invite, recapEmailsToGuests, manual }: RecapSkipReasonOptions) => {
  if (invite.cancelledAt !== null) return Option.some("invite-cancelled");
  if (invite.call.processingStatus !== "ready" || invite.call.summary === null)
    return Option.some("no-summary");
  if (manual) return Option.none();
  if (invite.recapSentAt !== null) return Option.some("already-sent");
  if (!recapEmailsToGuests) return Option.some("recap-emails-off");

  return Option.none();
};

export const SendCallRecapEmail = createJob({
  id: "send-call-recap-email",
  payload: Schema.Struct({ callInviteId: Schema.String, sentById: Schema.optional(Schema.String) }),
  run: Effect.fn("SendCallRecapEmailJob.run")(function* ({ callInviteId, sentById }) {
    const db = yield* PrismaService;

    const invite = yield* db.callInvite.findUnique({
      where: { id: callInviteId },
      include: CALL_RECAP_INVITE_INCLUDE,
    });
    if (invite === null) {
      return yield* Effect.logInfo("Skipping a call recap email for a missing invite", {
        callInviteId,
      });
    }

    const { callRecapEmailsToGuests } = yield* db.organization.findUniqueOrThrow({
      where: { id: invite.call.organizationId },
      select: { callRecapEmailsToGuests: true },
    });

    const skipReason = recapSkipReason({
      invite,
      recapEmailsToGuests: callRecapEmailsToGuests,
      manual: sentById !== undefined,
    });
    if (Option.isSome(skipReason)) {
      return yield* Effect.logInfo("Skipping a call recap email", {
        callInviteId,
        reason: skipReason.value,
      });
    }

    if (dev) {
      return yield* Effect.logDebug("Skipping call recap email delivery in local development", {
        callInviteId,
      });
    }

    const resend = yield* Resend;
    const scheduling = yield* CallScheduling;

    const nowMs = yield* Clock.currentTimeMillis;
    const expiresAt = nowMs + Duration.toMillis(CALL_RECAP_TTL);

    yield* Effect.transposeMapOption(
      Option.fromNullable(invite.recapTokenHash),
      forgetPublicRecapToken,
    ).pipe(logAndIgnoreFailure({ label: "Forgetting a replaced recap token failed" }));

    const { email, token } = yield* prepareCallRecapEmail({ invite, nowMs });

    yield* warmPublicRecap({
      token,
      access: {
        _tag: "guest",
        callId: invite.callId,
        inviteId: invite.id,
        expiresAt,
        participantIds: Array.filterMap(invite.call.participants, ({ id, inviteId }) =>
          inviteId === invite.id ? Option.some(id) : Option.none(),
        ),
      },
    }).pipe(
      logAndIgnoreFailure({ label: "Warming the public recap failed", context: { callInviteId } }),
    );
    yield* resend.emails
      .send(yield* renderedEmail(email))
      .pipe(withExternalServiceResilience("Failed to send call recap email", { callInviteId }));
    yield* db.callInvite.update({
      where: { id: callInviteId },
      data: { recapSentAt: new Date(nowMs), recapSentById: sentById ?? null },
    });
    yield* scheduling
      .schedulePublicRecapRevalidation({
        callIds: [invite.callId],
        delayMs: Duration.toMillis(Duration.sum(CALL_RECAP_TTL, RECAP_EXPIRY_REVALIDATION_MARGIN)),
      })
      .pipe(
        logAndIgnoreFailure({
          label: "Scheduling the recap expiry revalidation failed",
          context: { callInviteId },
        }),
      );
    yield* Effect.log("Call recap email sent", { callInviteId });
  }),
});
