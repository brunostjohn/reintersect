import { Array } from "effect";

export interface MarkdownSourceRange {
  readonly from: number;
  readonly to: number;
}

interface LocateMarkdownTextOptions {
  readonly raw: string;
  readonly text: string;
  readonly offset?: number;
  readonly selection?: MarkdownSourceRange;
}

export const locateMarkdownText = ({
  raw,
  text,
  offset = 0,
  selection,
}: LocateMarkdownTextOptions) => {
  const [end, lines] = Array.mapAccum(text.split(/(?<=\n)/), offset, (cursor, line) => {
    const from = raw.indexOf(line, cursor);
    return [from < 0 ? cursor : from + line.length, { from, length: line.length }];
  });
  const mapped =
    selection === undefined || lines.some((line) => line.from < 0)
      ? undefined
      : {
          from: lines.reduce(
            (length, line) =>
              length + Math.max(0, Math.min(line.length, selection.from - line.from)),
            0,
          ),
          to: lines.reduce(
            (length, line) => length + Math.max(0, Math.min(line.length, selection.to - line.from)),
            0,
          ),
        };
  return { end, selection: mapped };
};
