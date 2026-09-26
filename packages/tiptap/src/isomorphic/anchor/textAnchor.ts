import { TEXT_ANCHOR_CONTEXT_LENGTH, type TextAnchor } from "./schema";

export interface TextRange {
  readonly start: number;
  readonly end: number;
}

interface CreateTextAnchorOptions extends TextRange {
  readonly text: string;
}

export const createTextAnchor = ({ text, start, end }: CreateTextAnchorOptions): TextAnchor => ({
  exact: text.slice(start, end),
  prefix: text.slice(Math.max(0, start - TEXT_ANCHOR_CONTEXT_LENGTH), start),
  suffix: text.slice(end, end + TEXT_ANCHOR_CONTEXT_LENGTH),
  start,
});

export const textAnchorKey = (anchor: TextAnchor) => `${anchor.start}:${anchor.exact}`;
