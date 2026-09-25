import type { Directive, Finding, RawFinding, SuppressedRange } from "#audit/types";
import { locate } from "#audit/positions";

const DIRECTIVE = /(\/\/|<!--)\s*i18n-ignore(-file)?\b\s*(?::(.*?))?\s*(?:-->)?\s*$/;

const NODE_COMMENT = /^\s*i18n-ignore\s*(?::(.*))?$/s;

const FILE_DIRECTIVE_LINES = 5;

export const directiveReason = (comment: string) => {
  const match = NODE_COMMENT.exec(comment);

  return match === null ? undefined : (match[1] ?? "").trim();
};

export const directivesOf = (source: string, lineStarts: ReadonlyArray<number>) =>
  source.split("\n").flatMap((content, index): ReadonlyArray<Directive> => {
    const match = DIRECTIVE.exec(content);

    if (match === null) return [];

    return [
      {
        line: index + 1,
        offset: lineStarts[index] + match.index,
        scope: match[2] === undefined ? "node" : "file",
        style: match[1] === "//" ? "line" : "block",
        reason: (match[3] ?? "").trim(),
      },
    ];
  });

const fileReason = (directives: ReadonlyArray<Directive>) =>
  directives.find(
    (directive) => directive.scope === "file" && directive.line <= FILE_DIRECTIVE_LINES,
  )?.reason;

const lineReason = (directives: ReadonlyArray<Directive>, line: number) =>
  directives.find(
    (directive) =>
      directive.scope === "node" &&
      directive.style === "line" &&
      (directive.line === line || directive.line === line - 1),
  )?.reason;

const rangeReason = (ranges: ReadonlyArray<SuppressedRange>, offset: number) =>
  ranges.find((range) => range.start <= offset && offset < range.end)?.reason;

const missingReasons = (directives: ReadonlyArray<Directive>): ReadonlyArray<RawFinding> =>
  directives
    .filter((directive) => directive.reason === "")
    .map((directive) => ({
      offset: directive.offset,
      text: `i18n-ignore${directive.scope === "file" ? "-file" : ""}`,
      category: "suppression",
      context: "suppression without a reason",
    }));

export interface SuppressOptions {
  readonly file: string;
  readonly lineStarts: ReadonlyArray<number>;
  readonly raw: ReadonlyArray<RawFinding>;
  readonly directives: ReadonlyArray<Directive>;
  readonly ranges: ReadonlyArray<SuppressedRange>;
}

export const applySuppressions = (options: SuppressOptions): ReadonlyArray<Finding> => {
  const whole = fileReason(options.directives);

  return [...options.raw, ...missingReasons(options.directives)].map((raw) => {
    const position = locate(options.lineStarts, raw.offset);
    const reason =
      raw.category === "suppression"
        ? undefined
        : (whole ??
          rangeReason(options.ranges, raw.offset) ??
          lineReason(options.directives, position.line));

    return {
      file: options.file,
      line: position.line,
      column: position.column,
      text: raw.text,
      category: raw.category,
      context: raw.context,
      ignored: reason !== undefined,
      ...(reason === undefined || reason === "" ? {} : { reason }),
    };
  });
};
