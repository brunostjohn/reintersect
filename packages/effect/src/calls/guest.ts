import type { Call, CallInvite } from "@reintersect/database/generatedClient";
import type { CallGuestState, CallPresenceSnapshot } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import {
  CallGuestUnauthorizedError,
  type CallGuestUnauthorizedReason,
  CallLinkInvalidError,
  type CallLinkInvalidReason,
  CallNotFoundError,
  CallNotJoinableError,
} from "#errors/index";
import { joinWindowOpen, refuseMemberGuestName, validateGuestName } from "./access";
import { CALL_GUEST_CREDENTIAL_TTL_MS, CALL_MAX_GUESTS } from "./constants";
import { guestIdentity } from "./identity";
import { lockCallForUpdate, requireRow } from "./rows";
import {
  encodeGuestCredential,
  generateGuestSecret,
  generateShareToken,
  hashSecret,
  parseGuestCredential,
  timingSafeEqualHex,
} from "./secrets";

const linkInvalid = (reason: CallLinkInvalidReason) => new CallLinkInvalidError({ reason });

const unauthorized = (reason: CallGuestUnauthorizedReason) =>
  new CallGuestUnauthorizedError({ reason });

const isClosed = (call: Pick<Call, "status">) =>
  call.status === "ended" || call.status === "cancelled";

export interface GuestStateOptions {
  readonly call: CallPresenceSnapshot;
  readonly nowMs: number;
}

export const guestState = ({ call, nowMs }: GuestStateOptions): CallGuestState => {
  if (isClosed(call)) return "ended";
  if (!joinWindowOpen({ call, nowMs })) return "scheduled";
  if (call.status === "live" && call.presentMemberCount > 0) return "joinable";

  return "lobby";
};

export interface GuestEntryTokens {
  readonly shareToken?: string;
  readonly inviteToken?: string;
}

const circleTeamOf = (teamId: string | null) =>
  Option.match(Option.fromNullable(teamId), {
    onNone: () => Effect.fail(linkInvalid("unknown")),
    onSome: Effect.succeed,
  });

export const resolveGuestEntry = Effect.fn("calls.resolveGuestEntry")(function* ({
  shareToken,
  inviteToken,
}: GuestEntryTokens) {
  const db = yield* PrismaService;

  if (inviteToken !== undefined) {
    const { call, ...invite } = yield* db.callInvite
      .findUnique({
        where: { tokenHash: hashSecret(inviteToken) },
        include: { call: { select: { teamId: true } } },
      })
      .pipe(requireRow(() => linkInvalid("unknown")));

    if (invite.cancelledAt !== null) return yield* linkInvalid("inviteRevoked");

    const teamId = yield* circleTeamOf(call.teamId);

    return { callId: invite.callId, teamId, invite: Option.some(invite) };
  }
  if (shareToken === undefined) return yield* linkInvalid("unknown");

  const call = yield* db.call
    .findUnique({ where: { shareToken }, select: { id: true, teamId: true } })
    .pipe(requireRow(() => linkInvalid("unknown")));
  const teamId = yield* circleTeamOf(call.teamId);

  return { callId: call.id, teamId, invite: Option.none() };
});

export interface EnterCallAsGuestOptions extends GuestEntryTokens {
  readonly name: string;
  readonly email: string;
  readonly nowMs: number;
}

interface LinkGuestInviteOptions {
  readonly call: Pick<Call, "id" | "createdById">;
  readonly invite: Option.Option<CallInvite>;
  readonly email: string;
}

const linkGuestInvite = Effect.fn("calls.linkGuestInvite")(function* ({
  call,
  invite,
  email,
}: LinkGuestInviteOptions) {
  const db = yield* PrismaService;

  if (Option.isSome(invite)) return invite.value;

  return yield* db.callInvite.upsert({
    where: { callId_email: { callId: call.id, email } },
    create: { callId: call.id, email, invitedById: call.createdById },
    update: {},
  });
});

export const enterCallAsGuest = Effect.fn("calls.enterCallAsGuest")(function* (
  options: EnterCallAsGuestOptions,
) {
  const db = yield* PrismaService;

  const guestName = yield* validateGuestName(options.name);
  const { callId, invite } = yield* resolveGuestEntry(options);
  const secret = yield* generateGuestSecret;
  const now = new Date(options.nowMs);
  const verifiedInvite = Option.filter(
    invite,
    ({ sentAt, email }) => sentAt !== null && email === options.email,
  );

  yield* Effect.annotateCurrentSpan({
    "call.id": callId,
    "call.via_invite": Option.isSome(invite),
    "call.invite_verified": Option.isSome(verifiedInvite),
  });

  const entered = yield* db.$transaction(
    Effect.gen(function* () {
      const call = yield* lockCallForUpdate(callId);

      if (call.status === "ended" || call.status === "cancelled") {
        return yield* linkInvalid(call.status);
      }

      yield* refuseMemberGuestName({ call, guestName });

      const existing = yield* Option.match(
        Option.flatMap(verifiedInvite, ({ participantId }) => Option.fromNullable(participantId)),
        {
          onNone: () => Effect.succeedNone,
          onSome: (id) =>
            db.callParticipant
              .findFirst({ where: { id, callId, kind: "guest", emailVerifiedAt: { not: null } } })
              .pipe(Effect.map(Option.fromNullable)),
        },
      );
      const participant = yield* Option.match(existing, {
        onSome: ({ id }) => db.callParticipant.update({ where: { id }, data: { guestName } }),
        onNone: () =>
          Effect.gen(function* () {
            const guestCount = yield* db.callParticipant.count({
              where: {
                callId,
                kind: "guest",
                OR: [{ present: true }, { guestCredential: { expiresAt: { gt: now } } }],
              },
            });

            if (guestCount >= CALL_MAX_GUESTS) {
              return yield* new CallNotJoinableError({ callId, reason: "guestsFull" });
            }

            const id = createId();
            const linked = yield* linkGuestInvite({ call, invite, email: options.email });
            const created = yield* db.callParticipant.create({
              data: {
                id,
                callId,
                kind: "guest",
                identity: guestIdentity(id),
                guestName,
                guestEmail: options.email,
                inviteId: linked.id,
                invitedAt: linked.sentAt,
                emailVerifiedAt: Option.getOrNull(Option.as(verifiedInvite, now)),
              },
            });

            yield* Effect.transposeMapOption(verifiedInvite, (claimed) =>
              db.callInvite.updateMany({
                where: { id: claimed.id },
                data: { participantId: id },
              }),
            );

            return created;
          }),
      });
      const credential = {
        secretHash: hashSecret(secret),
        expiresAt: new Date(options.nowMs + CALL_GUEST_CREDENTIAL_TTL_MS),
      };

      yield* db.callGuestCredential.upsert({
        where: { participantId: participant.id },
        create: { participantId: participant.id, ...credential, createdAt: now },
        update: credential,
      });

      return { participant, call };
    }),
  );

  return {
    ...entered,
    credential: encodeGuestCredential({ participantId: entered.participant.id, secret }),
  };
});

export const authenticateGuest = Effect.fn("calls.authenticateGuest")(function* (header: string) {
  const db = yield* PrismaService;
  const nowMs = yield* Clock.currentTimeMillis;

  const presented = yield* Option.match(parseGuestCredential(header), {
    onNone: () => Effect.fail(unauthorized("malformed")),
    onSome: Effect.succeed,
  });
  const stored = yield* db.callGuestCredential
    .findUnique({
      where: { participantId: presented.participantId },
      include: { participant: { include: { call: true } } },
    })
    .pipe(requireRow(() => unauthorized("unknown")));
  const { call, ...participant } = stored.participant;

  if (!timingSafeEqualHex(hashSecret(presented.secret), stored.secretHash)) {
    return yield* unauthorized("mismatch");
  }
  if (stored.expiresAt.getTime() <= nowMs) return yield* unauthorized("expired");
  if (isClosed(call)) return yield* unauthorized("ended");

  yield* Effect.annotateCurrentSpan({ "call.id": call.id, "call.participant_id": participant.id });

  return { participant, call };
});

export const rotateShareToken = Effect.fn("calls.rotateShareToken")(function* (callId: string) {
  const db = yield* PrismaService;

  const shareToken = yield* generateShareToken;
  const rotated = yield* db.call.updateMany({ where: { id: callId }, data: { shareToken } });

  if (rotated.count === 0) return yield* new CallNotFoundError({ callId });

  return { shareToken };
});
