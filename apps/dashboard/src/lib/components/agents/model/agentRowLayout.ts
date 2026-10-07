import type { AgentEventRow, AgentSegmentRow } from "./agentRow";
import { isMainAgentMessagePart } from "@reintersect/database/agentTranscript";
import { Array, Match, Option, Schema } from "effect";
import { isSegmentEventRow, segmentText } from "./agentRow";
import { toCompactionRow } from "./compactionRow";
import { toExecuteKickoffRow } from "./executeKickoffRow";

const TURN_HEAD_ROW_PX = 8;
const USER_ROW_ESTIMATE_PX = 96;
const CHAIN_HEADER_PX = 28;
const CHAIN_SPACED_HEADER_PX = 44;
const CHAIN_ITEMS_INSET_PX = 12;
const CHAIN_ITEM_PX = 28;
const DORMANT_CHAIN_PX = 8;
const TEXT_LINE_ESTIMATE_PX = 24;
const TEXT_ROW_PADDING_PX = 16;
const TEXT_LINE_CHARS = 85;
const MAIN_AGENT_CHROME_PX = 66;
const DATA_ROW_ESTIMATE_PX = 96;
const QUIET_NOTE_PX = 32;
const FOOTER_PX = 96;
const COMPACT_FOOTER_PX = 56;
const CONTINUING_FOOTER_PX = 8;
const FOOTER_REACTIONS_PX = 36;
const COMPACTION_ROW_ESTIMATE_PX = 36;
const KICKOFF_CARD_PX = 116;
const KICKOFF_NOTE_PX = 56;

export type FooterLayout = "compact" | "continuing";

export interface AgentRowEstimateContext {
  activeMessageId: string | undefined;
  footerLayout: (messageId: string) => FooterLayout | undefined;
}

type RootKind = "user" | "assistant" | "compaction";

interface RootRow {
  kind: RootKind;
  messageId: string;
}

interface FooterLookahead {
  next: RootKind | undefined;
  compacted: boolean;
}

const isQuietNote = Schema.is(
  Schema.Struct({
    type: Schema.Literal("data-agentError"),
    data: Schema.Struct({ phase: Schema.Literal("recovered") }),
  }),
);

const isLiveChain = (segment: AgentSegmentRow, { activeMessageId }: AgentRowEstimateContext) =>
  !segment.complete &&
  segment.assistantMessageId === activeMessageId &&
  segment.assistantMessage?.completedAt == null;

const estimateChain = (segment: AgentSegmentRow, context: AgentRowEstimateContext) => {
  const header = segment.anchor === 0 ? CHAIN_HEADER_PX : CHAIN_SPACED_HEADER_PX;
  const itemCount = segment.summary?.itemCount ?? 0;

  if (isLiveChain(segment, context)) {
    return itemCount === 0 ? header : header + CHAIN_ITEMS_INSET_PX + CHAIN_ITEM_PX * itemCount;
  }

  return !segment.complete && itemCount === 0 ? DORMANT_CHAIN_PX : header;
};

const estimateFooter = (segment: AgentSegmentRow, context: AgentRowEstimateContext) => {
  const layout = context.footerLayout(segment.assistantMessageId);
  const settled = segment.assistantMessageId !== context.activeMessageId;
  const reactions =
    settled && (segment.assistantMessage?.reactions?.length ?? 0) > 0 ? FOOTER_REACTIONS_PX : 0;

  if (layout === "continuing") return CONTINUING_FOOTER_PX;

  return (layout === "compact" ? COMPACT_FOOTER_PX : FOOTER_PX) + reactions;
};

const estimateSegmentSize = (segment: AgentSegmentRow, context: AgentRowEstimateContext) =>
  Match.value(segment.kind).pipe(
    Match.when("chain", () => estimateChain(segment, context)),
    Match.when(
      "text",
      () =>
        TEXT_LINE_ESTIMATE_PX * Math.ceil(segmentText(segment).length / TEXT_LINE_CHARS) +
        TEXT_ROW_PADDING_PX +
        (isMainAgentMessagePart(segment.part) ? MAIN_AGENT_CHROME_PX : 0),
    ),
    Match.when("footer", () => estimateFooter(segment, context)),
    Match.orElse(() => (isQuietNote(segment.part) ? QUIET_NOTE_PX : DATA_ROW_ESTIMATE_PX)),
  );

export const estimateAgentRowSize = (event: AgentEventRow, context: AgentRowEstimateContext) => {
  if (isSegmentEventRow(event)) return estimateSegmentSize(event.assistantSegment, context);
  if (event.userMessage || event.localMessage) return USER_ROW_ESTIMATE_PX;
  if (event.assistantMessage) return TURN_HEAD_ROW_PX;

  return Option.match(Option.fromNullable(toExecuteKickoffRow(event)), {
    onNone: () => COMPACTION_ROW_ESTIMATE_PX,
    onSome: ({ note }) => (note === null ? KICKOFF_CARD_PX : KICKOFF_CARD_PX + KICKOFF_NOTE_PX),
  });
};

const rootRowOf = (event: AgentEventRow): Option.Option<RootRow> => {
  if (event.parentId != null || event.assistantSegment != null) return Option.none();
  if (event.assistantMessage) {
    return Option.some({ kind: "assistant", messageId: event.assistantMessage.id });
  }
  if (event.userMessage) return Option.some({ kind: "user", messageId: event.userMessage.id });

  return Option.map(Option.fromNullable(toCompactionRow(event)), ({ eventId }) => ({
    kind: "compaction",
    messageId: eventId,
  }));
};

const footerLayoutOf = ({ next, compacted }: FooterLookahead): Option.Option<FooterLayout> => {
  if (next === "assistant") return Option.some("continuing");
  if (compacted) return Option.some("compact");

  return Option.none();
};

export const loadedFooterLayouts = (rows: readonly AgentEventRow[]) => {
  const initial: FooterLookahead = { next: undefined, compacted: false };
  const [, layouts] = Array.mapAccum(
    Array.reverse(Array.filterMap(rows, rootRowOf)),
    initial,
    (ahead, root): readonly [FooterLookahead, Option.Option<readonly [string, FooterLayout]>] => {
      if (root.kind === "compaction") return [{ ...ahead, compacted: true }, Option.none()];

      const layout =
        root.kind === "assistant"
          ? Option.map(footerLayoutOf(ahead), (value) => [root.messageId, value] as const)
          : Option.none();

      return [{ next: root.kind, compacted: false }, layout];
    },
  );

  return new Map(Array.getSomes(layouts));
};
