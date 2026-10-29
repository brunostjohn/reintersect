import type { CallSpeakerRow } from "#stories/voice/speakers";
import type { StoryUnitPageOptions, StoryUnitSourceOptions } from "./types.ts";
import { CallSummarySchema } from "@reintersect/calls";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, Schema } from "effect";
import { loadCallGates } from "#stories/access/gateOf";
import { CALL_SPEAKER_SELECT, speakerMemberId } from "#stories/voice/speakers";
import { creditedItemText, summaryHandleSpeakers } from "#stories/voice/summarySpeakers";
import { feedCursor, storyUnitOf, storyUnitPageOf } from "./draft.ts";
import { callEligibility } from "./eligibility.ts";
import { loadUnitEntityKeys, unitKeysOf } from "./featureKeys.ts";
import { callUnitText } from "./text.ts";
import { callUnitKey } from "./types.ts";

const CALL_UNIT_SELECT = {
  id: true,
  title: true,
  summary: true,
  createdAt: true,
  startedAt: true,
  endedAt: true,
  participants: { select: CALL_SPEAKER_SELECT },
} satisfies Prisma.CallSelect;

const unitMemberIds = (participants: ReadonlyArray<CallSpeakerRow>) =>
  Array.filterMap(participants, (row) =>
    row.kind === "voice"
      ? speakerMemberId(row)
      : Option.filter(
          Option.fromNullable(row.memberId),
          () => row.firstJoinedAt !== null && row.kind !== "agent",
        ),
  );

export const callUnits = Effect.fn("stories.units.calls")(function* ({
  organizationId,
  ids,
}: StoryUnitSourceOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return [];

  const callIds = Array.dedupe(ids);
  const rows = yield* db.call.findMany({
    where: { id: { in: callIds }, organizationId },
    select: CALL_UNIT_SELECT,
  });
  const entityKeys = yield* loadUnitEntityKeys({
    organizationId,
    where: { callId: { in: callIds } },
    sourceOf: (row) => Option.fromNullable(row.callId),
  });
  const gates = yield* loadCallGates({ organizationId, ids: callIds });

  return Array.filterMap(rows, (row) =>
    Option.map(HashMap.get(gates, row.id), (gate) => {
      const summary = Schema.decodeUnknownOption(CallSummarySchema)(row.summary);
      const startedAt = row.startedAt ?? row.createdAt;

      return storyUnitOf({
        organizationId,
        kind: "call",
        sourceKey: callUnitKey(row.id),
        sourceId: row.id,
        gate,
        eligibility: callEligibility({ summarized: Option.isSome(summary) }),
        text: callUnitText({
          title: Option.fromNullable(row.title),
          headline: Option.map(summary, ({ headline }) => headline),
          topics: Option.match(summary, {
            onNone: () => [],
            onSome: (summarized) => {
              const speakers = summaryHandleSpeakers({
                summary: summarized,
                participants: row.participants,
              });

              return Array.map(summarized.topics, (topic) => ({
                title: topic.title,
                items: Array.map(topic.items, (item) => creditedItemText(speakers, item)),
              }));
            },
          }),
        }),
        startedAt,
        lastActivityAt: row.endedAt ?? startedAt,
        participantIds: unitMemberIds(row.participants),
        entityKeys: unitKeysOf(entityKeys, row.id),
        resourceKeys: [],
      });
    }),
  );
});

export const callUnitPage = Effect.fn("stories.units.callPage")(function* ({
  organizationId,
  after,
  limit,
}: StoryUnitPageOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.call.findMany({
    where: {
      organizationId,
      status: "ended",
      ...Option.match(after, {
        onNone: () => ({}),
        onSome: ({ at, id }) => ({
          OR: [{ updatedAt: { gt: new Date(at) } }, { updatedAt: new Date(at), id: { gt: id } }],
        }),
      }),
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true, updatedAt: true },
  });
  const units = yield* callUnits({ organizationId, ids: Array.map(rows, ({ id }) => id) });

  return storyUnitPageOf({
    after,
    limit,
    rows,
    units,
    cursorOf: ({ id, updatedAt }) => feedCursor(updatedAt, id),
  });
});
