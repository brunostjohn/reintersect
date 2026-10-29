import type { StoryMemoRow } from "#stories/voice/memoSpeakers";
import type { StoryEvidenceSpeaker } from "#stories/voice/types";
import type { EvidenceDraft, EvidenceLoadOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { ParsedStoryGate, parseStoryGate, type StoryGate } from "@reintersect/effect/schema";
import { Array, DateTime, Duration, Effect, HashMap, HashSet, Option, pipe, String } from "effect";
import { pairWhere } from "#dmExtras/load";
import { PUBLISHED_DM } from "#lib/publishedMessages";
import { DM_WINDOW_MAX_SPAN, sessionizeDmMessages } from "#stories/units/dmWindow";
import { memoEvidenceTexts, memoMessageText } from "#stories/units/memos";
import { memoMessageSpeakers, STORY_MEMO_SELECT } from "#stories/voice/memoSpeakers";
import { isAfterSince, provenanceGate } from "./draft.ts";
import { messageExcerpt } from "./excerpt.ts";

const SPAN_MS = Duration.toMillis(DM_WINDOW_MAX_SPAN);

const pairOf = (gate: StoryGate | null) =>
  pipe(
    Option.fromNullable(gate),
    Option.map(parseStoryGate),
    Option.filter(ParsedStoryGate.$is("Pair")),
  );

const relabeledSince = (since: EvidenceLoadOptions["since"], memos: ReadonlyArray<StoryMemoRow>) =>
  Array.some(
    memos,
    ({ status, segments }) =>
      status === "ready" &&
      Array.some(segments, ({ speaker }) =>
        Option.exists(Option.fromNullable(speaker.labeledAt), (labeledAt) =>
          isAfterSince(since, labeledAt),
        ),
      ),
  );

export const loadDmExcerpts = Effect.fn("stories.write.evidence.dmExcerpts")(function* ({
  organizationId,
  sources,
  since,
}: EvidenceLoadOptions) {
  const db = yield* PrismaService;

  const windows = Array.filterMap(
    Array.filter(sources, ({ kind }) => kind === "dmWindow"),
    (source) =>
      Option.map(
        Option.all({
          firstMessageId: Option.fromNullable(source.dmFirstMessageId),
          pair: pairOf(source.gate),
        }),
        ({ firstMessageId, pair }) => ({ source, firstMessageId, pair }),
      ),
  );
  const firstIds = Array.dedupe(Array.map(windows, ({ firstMessageId }) => firstMessageId));

  if (!Array.isNonEmptyReadonlyArray(firstIds)) return Array.empty<EvidenceDraft>();

  const firsts = yield* db.memberChatMessage.findMany({
    where: { id: { in: firstIds }, kind: "message", fromMember: { organizationId } },
    select: { id: true, createdAt: true },
  });

  const startedAt = HashMap.fromIterable(
    Array.map(firsts, ({ id, createdAt }) => [id, createdAt] as const),
  );
  const anchored = Array.filterMap(windows, (dmWindow) =>
    Option.map(HashMap.get(startedAt, dmWindow.firstMessageId), (start) => ({
      ...dmWindow,
      start,
    })),
  );

  if (!Array.isNonEmptyReadonlyArray(anchored)) return Array.empty<EvidenceDraft>();

  const rows = yield* db.memberChatMessage.findMany({
    where: {
      ...PUBLISHED_DM,
      kind: "message",
      fromMember: { organizationId },
      OR: Array.map(anchored, ({ pair, firstMessageId, start }) => ({
        AND: [
          pairWhere(pair),
          { OR: [{ createdAt: { gt: start } }, { createdAt: start, id: { gte: firstMessageId } }] },
          { createdAt: { lt: new Date(start.getTime() + SPAN_MS) } },
        ],
      })),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      content: true,
      createdAt: true,
      fromMemberId: true,
      toMemberId: true,
      voiceMemos: { select: STORY_MEMO_SELECT },
    },
  });
  const tombstones = yield* db.structuringTombstone.findMany({
    where: { kind: "dmMessage", entityId: { in: Array.map(rows, ({ id }) => id) } },
    select: { entityId: true },
  });

  const gone = HashSet.fromIterable(Array.map(tombstones, ({ entityId }) => entityId));
  const live = Array.filter(rows, ({ id }) => !HashSet.has(gone, id));
  const speakersOf = HashMap.fromIterable(
    Array.map(
      live,
      ({ id, content, voiceMemos }) =>
        [id, memoMessageSpeakers({ content, memos: voiceMemos })] as const,
    ),
  );
  const relabeled = HashSet.fromIterable(
    Array.map(
      Array.filter(live, ({ voiceMemos }) => relabeledSince(since, voiceMemos)),
      ({ id }) => id,
    ),
  );

  return Array.flatMap(anchored, ({ source, pair, firstMessageId, start }) => {
    const members = HashSet.make(pair.memberAId, pair.memberBId);
    const inPair = Array.filter(
      live,
      (row) =>
        row.fromMemberId !== row.toMemberId &&
        HashSet.has(members, row.fromMemberId) &&
        HashSet.has(members, row.toMemberId) &&
        (row.createdAt.getTime() > start.getTime() ||
          (row.createdAt.getTime() === start.getTime() && row.id >= firstMessageId)),
    );
    const opening = Option.filter(
      Array.head(
        sessionizeDmMessages(
          Array.map(inPair, ({ id, fromMemberId, createdAt, content, voiceMemos }) => ({
            id,
            authorId: fromMemberId,
            atMs: createdAt.getTime(),
            text: memoMessageText({ content, memos: memoEvidenceTexts(voiceMemos) }),
          })),
        ),
      ),
      (head) => head.firstMessageId === firstMessageId,
    );

    return pipe(
      Array.flatMap(Option.toArray(opening), ({ messages }) => messages),
      Array.filter(
        ({ id, atMs, text }) =>
          (isAfterSince(since, new Date(atMs)) || HashSet.has(relabeled, id)) &&
          String.isNonEmpty(text),
      ),
      Array.map((message) => ({
        id: `dmExcerpt:${message.id}`,
        kind: "dmExcerpt" as const,
        provenance: {
          kind: "dm_message" as const,
          ref: message.id,
          quote: null,
          ...provenanceGate(source.gate),
        },
        gate: source.gate,
        at: DateTime.unsafeFromDate(new Date(message.atMs)),
        authorMemberId: message.authorId,
        sourceKey: source.sourceKey,
        excerpt: messageExcerpt(message.text),
        phase: null,
        speakers: Option.getOrElse(HashMap.get(speakersOf, message.id), () =>
          Array.empty<StoryEvidenceSpeaker>(),
        ),
        run: { kind: "dm" as const, memberIds: [pair.memberAId, pair.memberBId] as const },
      })),
    );
  });
});
