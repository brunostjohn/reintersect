import type { CallParticipantKind } from "@reintersect/database/generatedClient";
import type { PublicRecapAccess, PublicRecapChrome } from "#types/publicRecap";
import {
  CallSummarySchema,
  resolveSummaryHandles,
  summaryProbableRefs,
  voiceDisplayNumbers,
} from "@reintersect/calls";
import { Array, Effect, Match, Option, Order, pipe, Schema, Struct } from "effect";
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
import { hashSecret } from "./secrets";

const notReady = () => new CallRecapUnavailableError({ reason: "notReady" });

interface ChromeParticipant {
  readonly kind: CallParticipantKind;
  readonly memberId: string | null;
  readonly personMemberId: string | null;
  readonly createdAt: Date;
  readonly id: string;
}

const devicesFirst = Order.mapInput(
  Order.boolean,
  (participant: ChromeParticipant) => participant.kind === "voice",
);

const listOrder = Order.combine(
  Order.mapInput(Order.Date, (participant: ChromeParticipant) => participant.createdAt),
  Order.mapInput(Order.string, (participant: ChromeParticipant) => participant.id),
);

const publicKindOf = ({ kind, memberId, personMemberId }: ChromeParticipant) =>
  Match.value(kind).pipe(
    Match.when("external", () => "guest" as const),
    Match.when("voice", () =>
      (memberId ?? personMemberId ?? null) === null ? ("guest" as const) : ("member" as const),
    ),
    Match.orElse((other) => other),
  );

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
  const [participants, segments] = yield* Effect.all(
    [queries.chromeParticipants(callId), queries.speakerIds(callId)],
    { concurrency: "unbounded" },
  );
  const handles = resolveSummaryHandles({
    participants,
    speakerIds: new Set(Array.map(segments, ({ participantId }) => participantId)),
    stored: summary.handles,
  });
  const voiceNumbers = voiceDisplayNumbers(participants);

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
    participants: pipe(
      participants,
      Array.sort(devicesFirst),
      Array.dedupeWith(
        (left, right) =>
          handles.get(left.id) !== undefined && handles.get(left.id) === handles.get(right.id),
      ),
      Array.filter(
        (participant) => participant.kind !== "voice" || handles.get(participant.id) !== undefined,
      ),
      Array.sort(listOrder),
      Array.map((participant) => {
        const joined = participant.firstJoinedAt !== null;

        return {
          id: participant.id,
          name: displayNameForParticipant({
            kind: participant.kind,
            guestName: participant.guestName,
            actor: { externalWorkspaceName: participant.externalWorkspaceName },
            person: participant.personName === null ? null : { name: participant.personName },
            voiceIndex: participant.voiceIndex,
            voiceNumber: voiceNumbers.get(participant.id) ?? null,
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
          kind: publicKindOf(participant),
          image: joined ? participant.userImage : null,
          imageTransformedAt: joined
            ? (participant.userImageTransformedAt?.getTime() ?? null)
            : null,
          joined,
          handle: handles.get(participant.id) ?? null,
        };
      }),
    ),
    summary: Struct.omit(summary, "handles"),
    probableRefs: summaryProbableRefs({ summary, handles, participants, segments }),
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
