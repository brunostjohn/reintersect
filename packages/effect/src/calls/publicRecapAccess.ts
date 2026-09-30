import type { CallRecapUnavailableReason } from "#errors/index";
import type { PublicRecapAccess } from "#types/publicRecap";
import { Array, Duration, Effect, Match, Option } from "effect";
import { CallRecapUnavailableError } from "#errors/index";
import { isRecapTokenShape } from "#schema/externalReferences/reintersectCall";
import {
  cachePublicRecapAccess,
  readCachedPublicRecapAccess,
  type TrackPublicRecapPathOptions,
  trackPublicRecapPath,
} from "./publicRecapCache";
import { PUBLIC_RECAP_CACHE_TTL } from "./publicRecapKeys";
import { PublicRecapQueries } from "./publicRecapQueries";
import { hashSecret } from "./secrets";

const unavailable = (reason: CallRecapUnavailableReason) =>
  new CallRecapUnavailableError({ reason });

interface RecapReadiness {
  readonly processingStatus: string;
  readonly hasSummary: boolean;
}

const isReady = ({ processingStatus, hasSummary }: RecapReadiness) =>
  processingStatus === "ready" && hasSummary;

export interface PublicRecapTokenOptions {
  readonly token: string;
  readonly nowMs: number;
}

const notReadyFor = Effect.fn("calls.publicRecap.notReady")(function* ({
  callId,
  token,
}: TrackPublicRecapPathOptions) {
  yield* trackPublicRecapPath({ callId, token });

  return yield* unavailable("notReady");
});

const verifyPublicRecapToken = Effect.fn("calls.publicRecap.verifyToken")(function* ({
  token,
  nowMs,
}: PublicRecapTokenOptions) {
  const queries = yield* PublicRecapQueries;

  if (!isRecapTokenShape(token)) return yield* unavailable("unknown");

  const invite = Array.head(yield* queries.inviteByTokenHash(hashSecret(token)));

  if (Option.isSome(invite)) {
    const { id, callId, recapExpiresAt } = invite.value;

    yield* Effect.annotateCurrentSpan("call.id", callId);

    if (recapExpiresAt === null || recapExpiresAt.getTime() <= nowMs) {
      return yield* unavailable("expired");
    }
    if (!isReady(invite.value)) return yield* notReadyFor({ callId, token });

    const participants = yield* queries.inviteParticipantIds(id);

    return {
      _tag: "guest",
      callId,
      inviteId: id,
      expiresAt: recapExpiresAt.getTime(),
      participantIds: Array.map(participants, (participant) => participant.id),
    } satisfies PublicRecapAccess;
  }

  const shared = yield* queries.callByShareToken(token).pipe(
    Effect.flatMap((rows) =>
      Option.match(Array.head(rows), {
        onNone: () => Effect.fail(unavailable("unknown")),
        onSome: Effect.succeed,
      }),
    ),
  );

  yield* Effect.annotateCurrentSpan("call.id", shared.id);

  if (shared.status !== "ended" || !isReady(shared)) {
    return yield* notReadyFor({ callId: shared.id, token });
  }

  return { _tag: "share", callId: shared.id } satisfies PublicRecapAccess;
});

const accessTtl = (access: PublicRecapAccess, nowMs: number) =>
  Match.value(access).pipe(
    Match.tagsExhaustive({
      guest: ({ expiresAt }) =>
        Duration.min(PUBLIC_RECAP_CACHE_TTL, Duration.millis(expiresAt - nowMs)),
      share: () => PUBLIC_RECAP_CACHE_TTL,
    }),
  );

export const resolvePublicRecapAccess = Effect.fn("calls.publicRecap.resolveAccess")(function* ({
  token,
  nowMs,
}: PublicRecapTokenOptions) {
  const tokenHash = hashSecret(token);
  const cached = yield* readCachedPublicRecapAccess(tokenHash);

  const access = yield* Option.match(cached, {
    onSome: (hit) => Effect.succeed<PublicRecapAccess>(hit),
    onNone: () =>
      verifyPublicRecapToken({ token, nowMs }).pipe(
        Effect.tap((verified) =>
          cachePublicRecapAccess({ tokenHash, access: verified, ttl: accessTtl(verified, nowMs) }),
        ),
      ),
  });

  if (access._tag === "guest" && access.expiresAt <= nowMs) return yield* unavailable("expired");

  return access;
});
