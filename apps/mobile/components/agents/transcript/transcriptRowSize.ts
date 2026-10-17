import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { EntryEvent } from "@/lib/agents/transcriptEntries";
import type { TurnSegment } from "@/lib/agents/types";
import type { TranscriptRow } from "./transcriptRows";
import { Array, Number as Num, Option, Schema } from "effect";
import { progressText, segmentText } from "@/lib/agents/turnState";
import {
  TRANSCRIPT_EDGE_SLOT,
  TRANSCRIPT_ROW_GUTTER,
  TRANSCRIPT_ROW_SPACING,
  TRANSCRIPT_SIZE,
} from "./transcriptLayout";
import { charsPerLine, markdownHeight, visualLines } from "./transcriptTextHeight";

interface ContentNode {
  readonly text?: string | undefined;
  readonly content?: readonly ContentNode[] | undefined;
}

const ContentNodeSchema: Schema.Schema<ContentNode> = Schema.Struct({
  text: Schema.optional(Schema.String),
  content: Schema.optional(Schema.Array(Schema.suspend(() => ContentNodeSchema))),
});

const decodeContent = Schema.decodeUnknownOption(ContentNodeSchema);

export interface SizedEvent extends EntryEvent {
  readonly userMessage?: { readonly id: string; readonly content?: unknown } | null;
}

export interface SizedTurnView {
  readonly working: boolean;
  readonly message: unknown;
  readonly attachments: readonly unknown[];
}

export interface TranscriptRowSizeOptions<E extends SizedEvent, V extends SizedTurnView> {
  readonly row: TranscriptRow<E, V>;
  readonly width: number;
  readonly readOnly: boolean;
  readonly chainOpen: (segment: TurnSegment, active: boolean) => boolean;
}

const nodeLength = (node: ContentNode): number =>
  (node.text?.length ?? 0) + Num.sumAll(Array.map(node.content ?? [], nodeLength));

const paragraphLengths = (content: unknown) =>
  Option.match(decodeContent(content), {
    onNone: () => [],
    onSome: (root) => Array.map(root.content ?? [], nodeLength),
  });

const bubbleHeight = (lengths: readonly number[], width: number) => {
  const textWidth =
    (width - TRANSCRIPT_SIZE.bubbleInset) * TRANSCRIPT_SIZE.bubbleShare -
    TRANSCRIPT_SIZE.bubblePadX;
  const perLine = charsPerLine(textWidth, TRANSCRIPT_SIZE.readingCharPx);
  const lines = Num.sumAll(Array.map(lengths, (length) => visualLines(length, perLine)));

  return TRANSCRIPT_SIZE.bubblePadY + Math.max(1, lines) * TRANSCRIPT_SIZE.bubbleLine;
};

interface SizedText {
  readonly width: number;
  readonly height: number;
}

const segmentHeights = new WeakMap<TurnSegment, SizedText>();

const eventHeights = new WeakMap<object, SizedText>();

interface RememberedOptions<K extends object> {
  readonly cache: WeakMap<K, SizedText>;
  readonly key: K;
  readonly width: number;
  readonly measure: () => number;
}

const remembered = <K extends object>({ cache, key, width, measure }: RememberedOptions<K>) => {
  const cached = cache.get(key);
  if (cached !== undefined && cached.width === width) return cached.height;

  const height = measure();
  cache.set(key, { width, height });

  return height;
};

const outcomeHeight = (segment: TurnSegment, width: number) =>
  TRANSCRIPT_SIZE.outcomeChrome +
  visualLines(
    segmentText(segment).length,
    charsPerLine(width - TRANSCRIPT_SIZE.outcomeInset, TRANSCRIPT_SIZE.outcomeCharPx),
  ) *
    TRANSCRIPT_SIZE.outcomeLine;

interface SegmentSizeOptions {
  readonly segment: TurnSegment;
  readonly width: number;
  readonly working: boolean;
  readonly chainOpen: (segment: TurnSegment, active: boolean) => boolean;
}

const segmentHeight = ({ segment, width, working, chainOpen }: SegmentSizeOptions) => {
  switch (segment.kind) {
    case "chain": {
      const items = Math.max(segment.itemCount, segment.items.length);
      if (items === 0 || !chainOpen(segment, working && !segment.complete))
        return TRANSCRIPT_SIZE.chainHeader;

      return (
        TRANSCRIPT_SIZE.chainHeader +
        TRANSCRIPT_SIZE.chainPadding +
        items * TRANSCRIPT_SIZE.chainItem +
        (items - 1) * TRANSCRIPT_SIZE.chainItemGap
      );
    }
    case "text":
      return remembered({
        cache: segmentHeights,
        key: segment,
        width,
        measure: () => markdownHeight(segmentText(segment), width),
      });
    case "update":
      return remembered({
        cache: segmentHeights,
        key: segment,
        width,
        measure: () => markdownHeight(progressText(segment), width),
      });
    case "error":
      return TRANSCRIPT_SIZE.errorCard;
    default:
      return outcomeHeight(segment, width);
  }
};

const turnEndHeight = (view: SizedTurnView, readOnly: boolean) => {
  const attachments = view.attachments.length > 0 ? TRANSCRIPT_SIZE.attachments : 0;
  if (readOnly || view.working || view.message === undefined) return attachments;

  return attachments + TRANSCRIPT_SIZE.actions;
};

const liveLengths = (message: AgentUIMessage) =>
  Array.flatMap(message.parts, (part) => {
    if (part.type === "text") return Array.map(part.text.split("\n"), (line) => line.length);

    return part.type === "data-userContent" ? paragraphLengths(part.data) : [];
  });

const rowBodyHeight = <E extends SizedEvent, V extends SizedTurnView>({
  row,
  width,
  readOnly,
  chainOpen,
}: TranscriptRowSizeOptions<E, V>) => {
  switch (row.kind) {
    case "event": {
      const { userMessage } = row.event;
      if (userMessage == null) return TRANSCRIPT_SIZE.system;

      return remembered({
        cache: eventHeights,
        key: row.event,
        width,
        measure: () => bubbleHeight(paragraphLengths(userMessage.content), width),
      });
    }
    case "live":
      return remembered({
        cache: eventHeights,
        key: row.message,
        width,
        measure: () => bubbleHeight(liveLengths(row.message), width),
      });
    case "segment":
      return segmentHeight({ segment: row.segment, width, working: row.view.working, chainOpen });
    case "turnEnd":
      return turnEndHeight(row.view, readOnly);
    case "gap":
      return TRANSCRIPT_EDGE_SLOT;
  }
};

export const transcriptRowSize = <E extends SizedEvent, V extends SizedTurnView>(
  options: TranscriptRowSizeOptions<E, V>,
) =>
  TRANSCRIPT_ROW_SPACING[options.row.spacing] +
  rowBodyHeight({
    ...options,
    width: Math.max(0, options.width - 2 * TRANSCRIPT_ROW_GUTTER),
  });
