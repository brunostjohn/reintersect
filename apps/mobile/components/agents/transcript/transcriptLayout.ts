import type { RowSpacing } from "./transcriptRows";

export const TRANSCRIPT_ROW_GUTTER = 16;

export const TRANSCRIPT_EDGE_SLOT = 44;

export const TRANSCRIPT_ROW_SPACING: Readonly<Record<RowSpacing, number>> = {
  none: 0,
  inner: 8,
  entry: 24,
};

export const TRANSCRIPT_SIZE = {
  readingLine: 25,
  readingCharPx: 8.6,
  headingLine: 26,
  headingMargin: 12,
  blockGap: 12,
  listIndent: 24,
  listItemGap: 4,
  tableRow: 40,
  codeLine: 22,
  codeChrome: 48,
  mermaidChrome: 34,
  mermaidPlaceholder: 160,
  bubbleInset: 40,
  bubbleShare: 0.85,
  bubblePadX: 32,
  bubblePadY: 20,
  bubbleLine: 24,
  chainHeader: 32,
  chainPadding: 8,
  chainItem: 36,
  chainItemGap: 8,
  errorCard: 140,
  outcomeChrome: 38,
  outcomeLine: 20,
  outcomeCharPx: 7.6,
  outcomeInset: 48,
  actions: 44,
  attachments: 88,
  system: 52,
} as const;

export const TRANSCRIPT_ROW_ESTIMATE = 48;
