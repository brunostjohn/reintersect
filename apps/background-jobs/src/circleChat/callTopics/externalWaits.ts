import type { CallSummary } from "@reintersect/calls";
import { CallSummarySchema } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { isProbableResolution } from "@reintersect/voice";
import { Array, Clock, Effect, HashMap, HashSet, Option, Order, pipe, Schema } from "effect";
import { scheduleConversationStatusEvent } from "#circleChat/status/schedule";
import { timelineOrigin } from "#memory/callTurns";
import { withoutExistingExternalWaits } from "#people/existingExternalWaits";

const CITE_PATTERN = /^s(\d+)$/;

const citedSeqs = (topic: CallSummary["topics"][number]) =>
  Array.flatMap(topic.items, ({ cites }) =>
    Array.filterMap(cites, (cite) =>
      Option.map(Option.fromNullable(CITE_PATTERN.exec(cite)?.[1]), Number),
    ),
  );

interface TopicDistance {
  readonly index: number;
  readonly distance: number;
}

const byDistance = Order.combine(
  Order.mapInput(Order.number, ({ distance }: TopicDistance) => distance),
  Order.mapInput(Order.number, ({ index }: TopicDistance) => index),
);

export interface AskTopicOptions {
  readonly summary: CallSummary;
  readonly seq: number;
}

export const askTopicIndex = ({ summary, seq }: AskTopicOptions) =>
  pipe(
    summary.topics,
    Array.filterMap((topic, index) =>
      Option.map(
        Array.match(citedSeqs(topic), {
          onEmpty: () => Option.none<number>(),
          onNonEmpty: (seqs) =>
            Option.some(Math.min(...Array.map(seqs, (cited) => Math.abs(cited - seq)))),
        }),
        (distance): TopicDistance => ({ index, distance }),
      ),
    ),
    Array.sort(byDistance),
    Array.head,
    Option.map(({ index }) => index),
  );

export interface TopicLanding {
  readonly index: number;
  readonly postId: string;
}

export interface RecordCallExternalWaitsOptions {
  readonly callId: string;
  readonly teamId: string;
  readonly transcriptVersion: number;
  readonly summary: CallSummary;
  readonly landings: ReadonlyArray<TopicLanding>;
  readonly asks: "all" | "readdressable";
}

export const recordCallExternalWaits = Effect.fn("circleChat.callTopics.externalWaits")(
  function* ({
    callId,
    teamId,
    transcriptVersion,
    summary,
    landings,
    asks: considered,
  }: RecordCallExternalWaitsOptions) {
    const db = yield* PrismaService;

    const call = yield* db.call.findUnique({
      where: { id: callId },
      select: {
        organizationId: true,
        postId: true,
        timelineOriginMs: true,
        startedAt: true,
        createdAt: true,
      },
    });

    if (call === null) return 0;

    const asks = yield* db.callLiveItem.findMany({
      where: {
        callId,
        kind: "ask",
        status: "open",
        transcriptVersion,
        addresseePerson: { kind: "external" },
        addresseeParticipantId: considered === "readdressable" ? { not: null } : undefined,
      },
      orderBy: [{ atMs: "asc" }, { id: "asc" }],
      select: {
        text: true,
        segmentSeq: true,
        atMs: true,
        addresseePerson: { select: { id: true, mergedIntoId: true } },
        addresseeParticipant: { select: { voiceResolution: true } },
        speaker: { select: { personId: true, person: { select: { mergedIntoId: true } } } },
      },
    });

    if (!Array.isNonEmptyReadonlyArray(asks)) return 0;

    const postOfTopic = HashMap.fromIterable(
      Array.map(landings, ({ index, postId }) => [index, postId] as const),
    );
    const originMs = timelineOrigin(call);
    const planned = Array.filterMap(asks, (ask) =>
      Option.all({
        personId: pipe(
          Option.fromNullable(ask.addresseePerson),
          Option.map(({ id, mergedIntoId }) => mergedIntoId ?? id),
          Option.filter((id) => id !== (ask.speaker.person?.mergedIntoId ?? ask.speaker.personId)),
        ),
        postId: pipe(
          askTopicIndex({ summary, seq: ask.segmentSeq }),
          Option.flatMap((index) => HashMap.get(postOfTopic, index)),
          Option.orElse(() => Option.fromNullable(call.postId)),
        ),
      }).pipe(
        Option.map(({ personId, postId }) => ({
          organizationId: call.organizationId,
          teamId,
          postId,
          personId,
          since: new Date(originMs + ask.atMs),
          why: ask.text,
          source: "call" as const,
          sourceRef: `${callId}:${ask.segmentSeq}`,
          probable: isProbableResolution(ask.addresseeParticipant?.voiceResolution ?? null),
        })),
      ),
    );
    const cards = yield* db.conversationCard.findMany({
      where: {
        id: { in: Array.dedupe(Array.map(planned, ({ postId }) => postId)) },
        teamId,
        post: { mergedIntoPostId: null },
      },
      select: { id: true },
    });
    const live = HashSet.fromIterable(Array.map(cards, ({ id }) => id));
    const rows = yield* withoutExistingExternalWaits(
      Array.filter(planned, ({ postId }) => HashSet.has(live, postId)),
    );

    if (!Array.isNonEmptyReadonlyArray(rows)) return 0;

    const created = yield* db.conversationExternalWait.createMany({
      data: rows,
      skipDuplicates: true,
    });
    const recordedAtMs = yield* Clock.currentTimeMillis;

    yield* Effect.forEach(
      Array.dedupe(Array.map(rows, ({ postId }) => postId)),
      (postId) =>
        scheduleConversationStatusEvent({
          teamId,
          postId,
          event: { _tag: "ExternalWaits" },
          atMs: recordedAtMs,
        }),
      { discard: true },
    ).pipe(Effect.when(() => created.count > 0));
    yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.external_waits": created.count });

    return created.count;
  },
  (effect, { callId }) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Couldn't record a call's external waits",
        context: { callId },
      }),
    ),
);

export interface RecordMissingCallExternalWaitsOptions {
  readonly callId: string;
  readonly transcriptVersion: number;
}

export const recordMissingCallExternalWaits = Effect.fn(
  "circleChat.callTopics.missingExternalWaits",
)(function* ({ callId, transcriptVersion }: RecordMissingCallExternalWaitsOptions) {
  const db = yield* PrismaService;

  const call = yield* db.call.findFirst({
    where: { id: callId, summaryTranscriptVersion: transcriptVersion, recapDeletedAt: null },
    select: { teamId: true, summary: true },
  });
  const teamId = Option.flatMap(Option.fromNullable(call), (found) =>
    Option.fromNullable(found.teamId),
  );
  const summary = Option.flatMap(Option.fromNullable(call), (found) =>
    Schema.decodeUnknownOption(CallSummarySchema)(found.summary),
  );

  if (Option.isNone(teamId) || Option.isNone(summary)) return;

  const events = yield* db.teamMessageBoardPostEvent.findMany({
    where: { callId, kind: "callTopic", callTopicIndex: { not: null } },
    orderBy: { id: "desc" },
    select: { rootPostId: true, callTopicIndex: true },
  });
  const landings = pipe(
    events,
    Array.filterMap(({ rootPostId, callTopicIndex }) =>
      Option.map(
        Option.fromNullable(callTopicIndex),
        (index): TopicLanding => ({ index, postId: rootPostId }),
      ),
    ),
    Array.dedupeWith((left, right) => left.index === right.index),
  );

  if (!Array.isNonEmptyReadonlyArray(landings)) return;

  yield* recordCallExternalWaits({
    callId,
    teamId: teamId.value,
    transcriptVersion,
    summary: summary.value,
    landings,
    asks: "readdressable",
  });
});
