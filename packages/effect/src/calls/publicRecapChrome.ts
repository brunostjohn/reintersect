import type { PublicRecapAccess, PublicRecapChrome } from "#types/publicRecap";
import { CallSummarySchema } from "@reintersect/calls";
import { Array, Effect, Option, Schema } from "effect";
import { CallRecapUnavailableError } from "#errors/index";
import { displayNameForParticipant } from "./chat";
import { resolvePublicRecapAccess } from "./publicRecapAccess";
import {
  cachePublicRecapAccess,
  cachePublicRecapChrome,
  readCachedPublicRecapChrome,
  trackPublicRecapPath,
} from "./publicRecapCache";
import { PUBLIC_RECAP_CACHE_TTL } from "./publicRecapKeys";
import { PublicRecapQueries } from "./publicRecapQueries";
import { summaryHandlesByParticipant } from "./recap";
import { hashSecret } from "./secrets";

const notReady = () => new CallRecapUnavailableError({ reason: "notReady" });

export const buildPublicRecapChrome = Effect.fn("calls.publicRecap.buildChrome")(function* (
  callId: string,
) {
  const queries = yield* PublicRecapQueries;

  const call = yield* queries.chromeCall(callId).pipe(
    Effect.flatMap((rows) =>
      Option.match(Array.head(rows), {
        onNone: () => Effect.fail(notReady()),
        onSome: Effect.succeed,
      }),
    ),
  );

  if (call.status !== "ended" || call.processingStatus !== "ready") return yield* notReady();

  const summary = yield* Schema.decodeUnknown(CallSummarySchema)(call.summary).pipe(
    Effect.catchTag("ParseError", () => Effect.fail(notReady())),
  );
  const [participants, speakers] = yield* Effect.all(
    [queries.chromeParticipants(callId), queries.speakerIds(callId)],
    { concurrency: "unbounded" },
  );
  const handles = summaryHandlesByParticipant({
    participants,
    speakerIds: new Set(Array.map(speakers, ({ participantId }) => participantId)),
  });

  return {
    call: {
      title: call.title,
      workspaceName: call.workspaceName,
      workspaceLogo: call.workspaceLogo,
      workspaceLogoTransformedAt: call.workspaceLogoTransformedAt?.getTime() ?? null,
      startedAt: call.startedAt?.getTime() ?? null,
      endedAt: call.endedAt?.getTime() ?? null,
      durationSeconds: call.durationSeconds,
      degraded: call.degraded,
      degradedGapMinutes: call.degradedGapMinutes,
    },
    participants: Array.map(participants, (participant) => {
      const joined = participant.firstJoinedAt !== null;

      return {
        id: participant.id,
        name: displayNameForParticipant({
          kind: participant.kind,
          guestName: participant.guestName,
          actor: { externalWorkspaceName: participant.externalWorkspaceName },
          member:
            participant.userName === null
              ? null
              : {
                  user: {
                    name: participant.userName,
                    firstName: participant.userFirstName,
                    lastName: participant.userLastName,
                  },
                },
        }),
        kind: participant.kind === "external" ? "guest" : participant.kind,
        image: joined ? participant.userImage : null,
        imageTransformedAt: joined ? (participant.userImageTransformedAt?.getTime() ?? null) : null,
        joined,
        handle: handles.get(participant.id) ?? null,
      };
    }),
    summary,
  } satisfies PublicRecapChrome;
});

const loadPublicRecapChrome = Effect.fn("calls.publicRecap.loadChrome")(function* (callId: string) {
  const cached = yield* readCachedPublicRecapChrome(callId);

  return yield* Option.match(cached, {
    onSome: (chrome) => Effect.succeed<PublicRecapChrome>(chrome),
    onNone: () =>
      buildPublicRecapChrome(callId).pipe(
        Effect.tap((chrome) => cachePublicRecapChrome({ callId, chrome })),
      ),
  });
});

export interface ReadPublicRecapOptions {
  readonly token: string;
  readonly nowMs: number;
}

export const readPublicRecap = Effect.fn("calls.publicRecap.read")(function* ({
  token,
  nowMs,
}: ReadPublicRecapOptions) {
  const access = yield* resolvePublicRecapAccess({ token, nowMs });

  yield* Effect.annotateCurrentSpan("call.id", access.callId);

  const chrome = yield* loadPublicRecapChrome(access.callId);

  yield* trackPublicRecapPath({ callId: access.callId, token });

  return {
    ...chrome,
    viewerParticipantIds: access._tag === "guest" ? access.participantIds : [],
  };
});

export interface WarmPublicRecapOptions {
  readonly token: string;
  readonly access: PublicRecapAccess;
}

export const warmPublicRecap = Effect.fn("calls.publicRecap.warm")(function* ({
  token,
  access,
}: WarmPublicRecapOptions) {
  yield* loadPublicRecapChrome(access.callId);
  yield* cachePublicRecapAccess({
    tokenHash: hashSecret(token),
    access,
    ttl: PUBLIC_RECAP_CACHE_TTL,
  });
  yield* trackPublicRecapPath({ callId: access.callId, token });
});
