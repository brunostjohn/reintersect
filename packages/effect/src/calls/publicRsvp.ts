import { Array, Duration, Effect, Option, Schema } from "effect";
import { CallLinkInvalidError } from "#errors/index";
import { RedisClientService } from "#services/redis";
import { PublicRsvpResponseSchema } from "#types/publicRsvp";
import { userDisplayName } from "#utils/userDisplayName";
import { DEFAULT_CALL_DURATION_MINUTES } from "./constants";
import {
  forgetPublicToken,
  readPublicCache,
  trackedPublicTokens,
  trackPublicToken,
  writePublicCache,
} from "./publicCache";
import { PUBLIC_RECAP_CACHE_TTL, publicRsvpInviteKey, publicRsvpPathsKey } from "./publicRecapKeys";
import { PublicRsvpQueries } from "./publicRsvpQueries";
import { hashSecret } from "./secrets";

const scheduledEnd = (start: Date, durationMinutes: number | null) =>
  start.getTime() +
  Duration.toMillis(Duration.minutes(durationMinutes ?? DEFAULT_CALL_DURATION_MINUTES));

const PublicRsvpEntryJson = Schema.parseJson(
  Schema.Struct({ callId: Schema.String, response: PublicRsvpResponseSchema }),
);

type PublicRsvpEntry = typeof PublicRsvpEntryJson.Type;

const buildPublicRsvp = Effect.fn("calls.publicRsvp.build")(function* (tokenHash: string) {
  const queries = yield* PublicRsvpQueries;

  const row = yield* queries.inviteByTokenHash(tokenHash).pipe(
    Effect.flatMap((rows) =>
      Option.match(Array.head(rows), {
        onNone: () => Effect.fail(new CallLinkInvalidError({ reason: "unknown" })),
        onSome: Effect.succeed,
      }),
    ),
  );

  return {
    callId: row.callId,
    response: {
      call: {
        title: row.title,
        workspaceName: row.workspaceName,
        workspaceLogo: row.workspaceLogo,
        workspaceLogoTransformedAt: row.workspaceLogoTransformedAt?.getTime() ?? null,
        scheduledFor: row.scheduledFor?.getTime() ?? null,
        endsAt: Option.getOrNull(
          Option.map(Option.fromNullable(row.scheduledFor), (start) =>
            scheduledEnd(start, row.durationMinutes),
          ),
        ),
        status: row.status,
        shareToken: row.shareToken,
      },
      inviter: {
        id: row.inviterId,
        name: userDisplayName({
          name: row.inviterName,
          firstName: row.inviterFirstName,
          lastName: row.inviterLastName,
        }),
        image: row.inviterImage,
        imageTransformedAt: row.inviterImageTransformedAt?.getTime() ?? null,
      },
      invite: {
        email: row.email,
        rsvp: row.rsvp,
        closed: row.status !== "scheduled" || row.cancelledAt !== null,
      },
    },
  } satisfies PublicRsvpEntry;
});

const cachePublicRsvp = Effect.fn("calls.publicRsvp.cache")(function* (
  tokenHash: string,
  entry: PublicRsvpEntry,
) {
  const json = yield* Schema.encode(PublicRsvpEntryJson)(entry).pipe(Effect.orDie);

  yield* writePublicCache({
    key: publicRsvpInviteKey(tokenHash),
    json,
    ttl: PUBLIC_RECAP_CACHE_TTL,
  });
});

export const readPublicRsvp = Effect.fn("calls.publicRsvp.read")(function* (token: string) {
  const tokenHash = hashSecret(token);

  const cached = yield* readPublicCache({
    key: publicRsvpInviteKey(tokenHash),
    schema: PublicRsvpEntryJson,
  });
  const entry = yield* Option.match(cached, {
    onSome: (hit) => Effect.succeed<PublicRsvpEntry>(hit),
    onNone: () =>
      buildPublicRsvp(tokenHash).pipe(Effect.tap((built) => cachePublicRsvp(tokenHash, built))),
  });

  yield* Effect.annotateCurrentSpan("call.id", entry.callId);
  yield* trackPublicToken({ key: publicRsvpPathsKey(entry.callId), token });

  return entry.response;
});

export const forgetPublicRsvpToken = Effect.fn("calls.publicRsvp.forgetToken")(function* (
  tokenHash: string,
) {
  const redis = yield* RedisClientService;

  yield* redis.delete(publicRsvpInviteKey(tokenHash));
});

export interface ForgetPublicRsvpPathOptions {
  readonly callId: string;
  readonly token: string;
}

export const forgetPublicRsvpPath = ({ callId, token }: ForgetPublicRsvpPathOptions) =>
  forgetPublicToken({ key: publicRsvpPathsKey(callId), token });

export const evictPublicRsvps = Effect.fn("calls.publicRsvp.evict")(function* (callId: string) {
  const redis = yield* RedisClientService;

  const tokens = yield* trackedPublicTokens(publicRsvpPathsKey(callId));

  yield* redis.unlink(Array.map(tokens, (token) => publicRsvpInviteKey(hashSecret(token))));

  return tokens;
});
