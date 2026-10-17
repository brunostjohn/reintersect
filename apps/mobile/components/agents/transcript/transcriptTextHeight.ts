import { Array } from "effect";
import { knownMermaidHeight } from "@/components/agents/markdown/mermaidCache";
import { TRANSCRIPT_SIZE } from "./transcriptLayout";

export const visualLines = (length: number, perLine: number) =>
  Math.max(1, Math.ceil(length / Math.max(1, perLine)));

export const charsPerLine = (width: number, charPx: number) => Math.floor(width / charPx);

const mermaidHeight = (code: string) =>
  (knownMermaidHeight(code) ?? TRANSCRIPT_SIZE.mermaidPlaceholder) + TRANSCRIPT_SIZE.mermaidChrome;

const LINE_BREAK = /\r\n|\r/gu;
const FENCE_OPEN = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})([^\n]*)$/u;
const FENCE_CLOSE = /^ {0,3}([`~]+) *$/u;
const BACKTICK_INDENT = /^(\s+)```/u;
const LEADING_SPACE = /^\s+/u;
const HEADING = /^ {0,3}#{1,6}\s/u;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s/u;
const TABLE_ROW = /^\s*\|/u;
const TABLE_RULE = /^\s*\|?\s*:?-{3,}/u;

interface Fence {
  readonly marker: string;
  readonly mermaid: boolean;
  readonly indent: number;
  readonly count: number;
  readonly code: readonly string[];
}

interface ScanState {
  readonly height: number;
  readonly blocks: number;
  readonly open: number;
  readonly fence: Fence | null;
}

interface FencedLineOptions {
  readonly state: ScanState;
  readonly fence: Fence;
  readonly line: string;
}

interface ProseLineOptions {
  readonly state: ScanState;
  readonly line: string;
  readonly width: number;
}

const EMPTY_SCAN: ScanState = { height: 0, blocks: 0, open: 0, fence: null };

const closeBlock = (state: ScanState, height: number): ScanState => ({
  ...state,
  height: state.height + height,
  blocks: state.blocks + 1,
  open: 0,
});

const closeOpen = (state: ScanState) => (state.open > 0 ? closeBlock(state, state.open) : state);

const fenceHeight = (fence: Fence) =>
  fence.mermaid
    ? mermaidHeight(fence.code.join("\n"))
    : TRANSCRIPT_SIZE.codeChrome + fence.count * TRANSCRIPT_SIZE.codeLine;

const closeFence = (state: ScanState, fence: Fence) =>
  closeBlock({ ...state, fence: null }, fenceHeight(fence));

const closesFence = (line: string, marker: string) =>
  FENCE_CLOSE.exec(line)?.[1]?.startsWith(marker) ?? false;

const compensated = (line: string, indent: number) =>
  indent > 0 && (LEADING_SPACE.exec(line)?.[0].length ?? 0) >= indent ? line.slice(indent) : line;

const unclosedAtEnd = (fence: Fence, text: string) =>
  text.endsWith("\n") ? { ...fence, code: fence.code.slice(0, -1) } : fence;

const fencedLine = ({ state, fence, line }: FencedLineOptions): ScanState => {
  if (closesFence(line, fence.marker)) return closeFence(state, fence);

  return {
    ...state,
    fence: {
      ...fence,
      count: fence.count + 1,
      code: fence.mermaid ? [...fence.code, compensated(line, fence.indent)] : fence.code,
    },
  };
};

const proseLine = ({ state, line, width }: ProseLineOptions): ScanState => {
  const opened = FENCE_OPEN.exec(line);
  if (opened !== null) {
    const [, marker = "```", info = ""] = opened;

    return {
      ...closeOpen(state),
      fence: {
        marker,
        mermaid: info.trim().toLowerCase() === "mermaid",
        indent: BACKTICK_INDENT.exec(line)?.[1]?.length ?? 0,
        count: 0,
        code: [],
      },
    };
  }
  if (line.trim().length === 0) return closeOpen(state);
  if (HEADING.test(line)) {
    const closed = closeOpen(state);
    const lines = visualLines(line.length, charsPerLine(width, TRANSCRIPT_SIZE.readingCharPx));

    return closeBlock(
      closed,
      lines * TRANSCRIPT_SIZE.headingLine + (closed.blocks > 0 ? TRANSCRIPT_SIZE.headingMargin : 0),
    );
  }
  if (TABLE_ROW.test(line)) {
    return TABLE_RULE.test(line)
      ? state
      : { ...state, open: state.open + TRANSCRIPT_SIZE.tableRow };
  }
  if (LIST_ITEM.test(line)) {
    const perLine = charsPerLine(width - TRANSCRIPT_SIZE.listIndent, TRANSCRIPT_SIZE.readingCharPx);
    const gap = state.open > 0 ? TRANSCRIPT_SIZE.listItemGap : 0;

    return {
      ...state,
      open: state.open + gap + visualLines(line.length, perLine) * TRANSCRIPT_SIZE.readingLine,
    };
  }

  const perLine = charsPerLine(width, TRANSCRIPT_SIZE.readingCharPx);

  return {
    ...state,
    open: state.open + visualLines(line.length, perLine) * TRANSCRIPT_SIZE.readingLine,
  };
};

export const markdownHeight = (text: string, width: number) => {
  const normalized = text.replace(LINE_BREAK, "\n");
  const scanned = Array.reduce(normalized.split("\n"), EMPTY_SCAN, (state, line) =>
    state.fence === null
      ? proseLine({ state, line, width })
      : fencedLine({ state, fence: state.fence, line }),
  );
  const done =
    scanned.fence === null
      ? closeOpen(scanned)
      : closeFence(scanned, unclosedAtEnd(scanned.fence, normalized));

  return done.height + Math.max(0, done.blocks - 1) * TRANSCRIPT_SIZE.blockGap;
};
