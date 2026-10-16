import type { CheckFinding, FindingSeverity, Findings, SourceFile } from "./types";
import { Array, Order, pipe } from "effect";

interface FindingFields {
  readonly code: string;
  readonly message: string;
  readonly hint?: string;
  readonly file?: string;
  readonly line?: number;
  readonly column?: number;
}

const withSeverity =
  (severity: FindingSeverity) =>
  (fields: FindingFields): CheckFinding => ({ severity, ...fields });

export const errorFinding = withSeverity("error");

export const warningFinding = withSeverity("warning");

export const infoFinding = withSeverity("info");

export interface TextSpan {
  readonly start: number;
  readonly end: number;
}

const positionOf = (text: string, index: number) => {
  const lines = text.slice(0, index).split("\n");

  return { line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 };
};

export const locate = (source: SourceFile, { end, start }: TextSpan) => {
  const from = positionOf(source.text, start);
  const to = positionOf(source.text, Math.max(start, end - 1));

  return {
    file: source.path,
    line: from.line,
    column: from.column,
    endLine: to.line,
    endColumn: to.column,
  };
};

const SEVERITY_RANK: Record<FindingSeverity, number> = { error: 0, warning: 1, info: 2 };

const findingOrder = Order.combineAll<CheckFinding>([
  Order.mapInput(Order.number, ({ severity }) => SEVERITY_RANK[severity]),
  Order.mapInput(Order.string, ({ file }) => file ?? ""),
  Order.mapInput(Order.number, ({ line }) => line ?? 0),
]);

const findingKey = ({ code, file, line, message }: CheckFinding) =>
  `${code}\u0000${file ?? ""}\u0000${line ?? 0}\u0000${message}`;

export const settleFindings = (findings: Findings) =>
  pipe(
    findings,
    Array.dedupeWith((left, right) => findingKey(left) === findingKey(right)),
    Array.sort(findingOrder),
  );

export const quoted = (values: ReadonlyArray<string>) =>
  Array.join(
    Array.map(values, (value) => `"${value}"`),
    ", ",
  );
