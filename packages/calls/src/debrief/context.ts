import type { CallDebriefConversation, CallDebriefReply, CallDebriefSegment } from "./types";
import { Array, DateTime, HashSet, Order, pipe } from "effect";
import { estimateLineTokens, estimateTokens } from "#summary/tokens";
import { renderTranscriptLine } from "#transcript/group";
import { neutraliseDebriefTags } from "./render";

const DEBRIEF_CONVERSATION_TOKEN_BUDGET = 3000;

const DEBRIEF_TRANSCRIPT_TOKEN_BUDGET = 12_000;

const BODY_TRUNCATED_MARKER = "\n[body truncated]";

const REPLIES_OMITTED_MARKER = "[earlier replies omitted]";

const TRANSCRIPT_PARTIAL_MARKER = "[only part of the transcript is shown]";

const CHARACTERS_PER_TOKEN = 4;

const clipToTokens = (text: string, budget: number) => {
  const maxLength = budget * CHARACTERS_PER_TOKEN;

  if (text.length <= maxLength) return text;

  return `${text.slice(0, Math.max(0, maxLength - BODY_TRUNCATED_MARKER.length)).trimEnd()}${BODY_TRUNCATED_MARKER}`;
};

interface WithinBudgetOptions<A> {
  readonly entries: readonly A[];
  readonly budget: number;
  readonly tokens: (entry: A) => number;
}

const countWithinBudget = <A>({ entries, budget, tokens }: WithinBudgetOptions<A>) =>
  pipe(
    entries,
    Array.map(tokens),
    Array.scan(0, (total, count) => total + count),
    Array.drop(1),
    Array.takeWhile((total) => total <= budget),
    Array.length,
  );

const replyLine = ({ authorName, createdAtMs, text }: CallDebriefReply) =>
  neutraliseDebriefTags(
    `${authorName} (${DateTime.formatIsoDateUtc(DateTime.unsafeMake(createdAtMs))}): ${text.trim()}`,
  );

export const renderDebriefConversation = ({ title, body, replies }: CallDebriefConversation) => {
  const header = neutraliseDebriefTags(`Title: ${title}`);
  const clippedBody = clipToTokens(
    neutraliseDebriefTags(body.trim()),
    Math.floor(DEBRIEF_CONVERSATION_TOKEN_BUDGET / 2),
  );
  const newestFirst = pipe(
    replies,
    Array.sort(
      Order.reverse(Order.mapInput(Order.number, (reply: CallDebriefReply) => reply.createdAtMs)),
    ),
    Array.map(replyLine),
  );
  const kept = countWithinBudget({
    entries: newestFirst,
    budget:
      DEBRIEF_CONVERSATION_TOKEN_BUDGET -
      estimateTokens(header) -
      estimateTokens(clippedBody) -
      estimateLineTokens(REPLIES_OMITTED_MARKER),
    tokens: estimateLineTokens,
  });
  const shown = Array.reverse(Array.take(newestFirst, kept));
  const replyLines = kept < newestFirst.length ? [REPLIES_OMITTED_MARKER, ...shown] : shown;

  return [
    header,
    "",
    clippedBody || "(no body)",
    "",
    "Replies:",
    ...(replyLines.length === 0 ? ["(no replies)"] : replyLines),
  ].join("\n");
};

const transcriptLine = (segment: CallDebriefSegment) =>
  renderTranscriptLine({
    name: neutraliseDebriefTags(segment.speaker),
    startMs: segment.startMs,
    seq: segment.seq,
    text: neutraliseDebriefTags(segment.text),
  });

const BY_SEQ = Order.mapInput(Order.number, (segment: CallDebriefSegment) => segment.seq);

export interface SelectDebriefTranscriptOptions {
  readonly segments: readonly CallDebriefSegment[];
  readonly citedSeqs: readonly number[];
  readonly budget?: number;
}

export const selectDebriefTranscript = ({
  segments,
  citedSeqs,
  budget = DEBRIEF_TRANSCRIPT_TOKEN_BUDGET,
}: SelectDebriefTranscriptOptions) => {
  const cited = HashSet.fromIterable(citedSeqs);
  const [uncited, citedFirst] = Array.partition(Array.sort(segments, BY_SEQ), ({ seq }) =>
    HashSet.has(cited, seq),
  );
  const prioritised = [...citedFirst, ...uncited];
  const kept = countWithinBudget({
    entries: prioritised,
    budget: budget - estimateLineTokens(TRANSCRIPT_PARTIAL_MARKER),
    tokens: (segment) => estimateLineTokens(transcriptLine(segment)),
  });
  const shown = Array.sort(Array.take(prioritised, kept), BY_SEQ);
  const lines = Array.map(shown, transcriptLine);

  return {
    segmentSeqs: Array.map(shown, ({ seq }) => seq),
    text:
      kept < prioritised.length
        ? [TRANSCRIPT_PARTIAL_MARKER, ...lines].join("\n")
        : lines.join("\n"),
  };
};
