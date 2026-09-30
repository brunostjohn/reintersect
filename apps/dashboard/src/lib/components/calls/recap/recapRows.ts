import type { CallSummary } from "@reintersect/calls";
import type { RecapOffRecordGap, RecapPerson } from "@reintersect/recap-svelte";
import type { CallRecapChatMessageRow } from "@reintersect/zero";
import type { CallRecord } from "$lib/components/calls/callRecord";
import { summaryCitedSeqs } from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { CALL_RECAP_CITED_SEGMENTS_MAX } from "@reintersect/zero";
import { Array, Option, Order, Record, Schema } from "effect";

const decodeChatBody = Schema.decodeUnknownOption(Schema.parseJson(JsonContentSchema));

const EMPTY_CHAT_BODY = { type: "doc", content: [] };

export const recapTranscriptVersion = ({
  summaryTranscriptVersion,
  transcriptVersion,
}: Pick<CallRecord, "summaryTranscriptVersion" | "transcriptVersion">) =>
  summaryTranscriptVersion ?? transcriptVersion;

interface OffRecordGapsSource {
  readonly timelineOriginMs: number | null;
  readonly startedAt: number | null;
  readonly endedAt: number | null;
  readonly offRecordPeriods: ReadonlyArray<{
    readonly startedAt: number;
    readonly endedAt: number | null;
  }>;
}

export const recapOffRecordGaps = ({
  timelineOriginMs,
  startedAt,
  endedAt,
  offRecordPeriods,
}: OffRecordGapsSource) => {
  const originMs = timelineOriginMs ?? startedAt ?? 0;

  return Array.map(
    offRecordPeriods,
    (period): RecapOffRecordGap => ({
      startMs: Math.max(0, period.startedAt - originMs),
      endMs: Option.getOrNull(
        Option.map(Option.fromNullable(period.endedAt ?? endedAt), (at) =>
          Math.max(0, at - originMs),
        ),
      ),
    }),
  );
};

export const summaryCiteSeqs = (summary: CallSummary | null) =>
  summary === null
    ? []
    : Array.take(
        Array.sort(summaryCitedSeqs(summary), Order.number),
        CALL_RECAP_CITED_SEGMENTS_MAX,
      );

const recapChatReactions = (reactions: CallRecapChatMessageRow["reactions"]) =>
  Array.map(Record.values(Array.groupBy(reactions, ({ emoji }) => emoji)), (group) => ({
    emoji: group[0].emoji,
    count: group.length,
    identities: Array.map(group, ({ participantId }) => participantId),
  }));

export const recapChatMessage = (
  row: CallRecapChatMessageRow,
  people: ReadonlyMap<string, RecapPerson>,
) => {
  const body = Option.getOrElse(decodeChatBody(row.body), () => EMPTY_CHAT_BODY);

  return {
    id: row.id,
    participantId: row.participantId,
    name: people.get(row.participantId)?.name ?? m.calls_recap_someone(),
    body,
    text: projectAnchorText(body),
    createdAt: row.createdAt,
    reactions: recapChatReactions(row.reactions),
  };
};
