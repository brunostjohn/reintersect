import { PrismaService } from "@reintersect/database";
import { forgetPublicRsvpToken, readPublicRsvp } from "@reintersect/effect/calls";
import { AnalyticsService, Resend } from "@reintersect/effect/services";
import { dev, logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect, Match, Option, Schema } from "effect";
import {
  CALL_INVITE_INCLUDE,
  type CallMove,
  type LoadedCallInvite,
  prepareCallCancelledEmail,
  prepareCallInviteEmail,
  prepareCallMovedEmail,
} from "#calls/inviteEmail";
import { invalidatePublicRecaps } from "#calls/publicRecapInvalidation";
import { renderedEmail } from "#lib/email";
import { createJob, withExternalServiceResilience } from "#lib/jobs/index";

interface PrepareInviteEmailWithPageOptions {
  readonly invite: LoadedCallInvite;
  readonly move: Option.Option<CallMove>;
}

const prepareInviteEmailWithPage = Effect.fn("SendCallInviteEmailJob.prepareInvite")(function* ({
  invite,
  move,
}: PrepareInviteEmailWithPageOptions) {
  const replacedTokenHash = Option.fromNullable(invite.tokenHash);

  yield* Effect.transposeMapOption(replacedTokenHash, forgetPublicRsvpToken).pipe(
    logAndIgnoreFailure({
      label: "Forgetting a replaced RSVP page failed",
      context: { callInviteId: invite.id },
    }),
  );

  const { email, token } = yield* Option.match(move, {
    onNone: () => prepareCallInviteEmail(invite),
    onSome: (details) => prepareCallMovedEmail({ invite, move: details }),
  });

  yield* readPublicRsvp(token).pipe(
    logAndIgnoreFailure({
      label: "Warming the RSVP page failed",
      context: { callInviteId: invite.id },
    }),
  );

  return email;
});

const CallMoveSchema = Schema.Struct({
  movedByMemberId: Schema.String,
  previousScheduledForMs: Schema.Number,
  scheduleSequence: Schema.Number,
});

type InviteEmailKind = "invite" | "cancel" | "moved";

interface InviteSkipReasonOptions {
  invite: LoadedCallInvite;
  kind: InviteEmailKind;
  move: Option.Option<CallMove>;
}

const inviteSkipReason = ({ invite, kind, move }: InviteSkipReasonOptions) =>
  Match.value(kind).pipe(
    Match.when("cancel", () =>
      invite.sentAt === null ? Option.some("invite-never-sent") : Option.none(),
    ),
    Match.when("invite", () => {
      if (invite.cancelledAt !== null) return Option.some("invite-cancelled");
      if (invite.sentAt !== null && invite.tokenHash !== null) return Option.some("already-sent");
      if (invite.call.status === "ended" || invite.call.status === "cancelled")
        return Option.some("call-closed");

      return Option.none();
    }),
    Match.when("moved", () => {
      if (Option.isNone(move)) return Option.some("move-missing");
      if (invite.cancelledAt !== null) return Option.some("invite-cancelled");
      if (invite.sentAt === null) return Option.some("invite-never-sent");
      if (invite.call.status !== "scheduled") return Option.some("call-closed");
      if (invite.call.scheduleSequence !== move.value.scheduleSequence)
        return Option.some("superseded");

      return Option.none();
    }),
    Match.exhaustive,
  );

export const SendCallInviteEmail = createJob({
  id: "send-call-invite-email",
  payload: Schema.Struct({
    callInviteId: Schema.String,
    kind: Schema.Literal("invite", "cancel", "moved"),
    move: Schema.optional(CallMoveSchema),
  }),
  run: Effect.fn("SendCallInviteEmailJob.run")(function* ({
    callInviteId,
    kind,
    move: moveDetails,
  }) {
    const db = yield* PrismaService;

    const move = Option.fromNullable(moveDetails);
    const invite = yield* db.callInvite.findUnique({
      where: { id: callInviteId },
      include: CALL_INVITE_INCLUDE,
    });
    if (invite === null) {
      return yield* Effect.logInfo("Skipping call invite email for a missing invite", {
        callInviteId,
        kind,
      });
    }

    const skipReason = inviteSkipReason({ invite, kind, move });
    if (Option.isSome(skipReason)) {
      return yield* Effect.logInfo("Skipping call invite email", {
        callInviteId,
        kind,
        reason: skipReason.value,
      });
    }

    if (dev) {
      return yield* Effect.logDebug("Skipping call invite email delivery in local development", {
        callInviteId,
        kind,
      });
    }

    const resend = yield* Resend;
    const analytics = yield* AnalyticsService;

    const email = yield* Match.value(kind).pipe(
      Match.when("invite", () => prepareInviteEmailWithPage({ invite, move: Option.none() })),
      Match.when("moved", () => prepareInviteEmailWithPage({ invite, move })),
      Match.when("cancel", () => prepareCallCancelledEmail(invite)),
      Match.exhaustive,
    );

    yield* resend.emails
      .send(yield* renderedEmail(email))
      .pipe(
        withExternalServiceResilience("Failed to send call invite email", { callInviteId, kind }),
      );

    const now = new Date(yield* Clock.currentTimeMillis);

    yield* db.callInvite
      .update({
        where: { id: callInviteId },
        data: kind === "invite" ? { sentAt: now } : { cancelledAt: invite.cancelledAt ?? now },
      })
      .pipe(Effect.when(() => kind !== "moved"));
    yield* invalidatePublicRecaps({ callIds: [invite.callId] }).pipe(
      Effect.when(() => kind === "cancel" && invite.tokenHash !== null),
    );
    yield* analytics
      .forSubject({
        userId: invite.invitedBy.userId,
        orgId: invite.call.organizationId,
        memberId: invite.invitedById,
      })
      .capture("call_invite_sent", { call_id: invite.callId, kind });
    yield* Effect.log("Call invite email sent", { callInviteId, kind });
  }),
});
