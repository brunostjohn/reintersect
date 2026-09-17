import type { AgentUIMessage } from "#exports/ai/index";
import { Array, Option, Predicate, pipe } from "effect";

export const MEMORY_EVIDENCE_PART_MAX_CHARS = 1200;

const TRUNCATION_MARKER = "[truncated]";

export type MemoryMessagePart = AgentUIMessage["parts"][number];
export type MemoryToolPart = Extract<MemoryMessagePart, { toolCallId: string }>;

export const partInput = (part: MemoryToolPart): unknown =>
  "input" in part ? part.input : undefined;

export const partOutput = (part: MemoryToolPart): unknown =>
  "output" in part ? part.output : undefined;

const partErrorText = (part: MemoryToolPart) =>
  "errorText" in part && Predicate.isString(part.errorText) ? part.errorText : "";

export const stringField = (value: unknown, key: string) =>
  pipe(
    Option.liftPredicate(value, Predicate.isRecord),
    Option.flatMapNullable((record) => record[key]),
    Option.filter(Predicate.isString),
    Option.filter((text) => text.length > 0),
  );

const numberField = (value: unknown, key: string) =>
  pipe(
    Option.liftPredicate(value, Predicate.isRecord),
    Option.flatMapNullable((record) => record[key]),
    Option.filter(Predicate.isNumber),
  );

const keyLinesText = (output: unknown) =>
  pipe(
    Option.liftPredicate(output, Predicate.isRecord),
    Option.flatMapNullable((record) => record.keyLines),
    Option.map((lines) =>
      pipe(Array.ensure(lines), Array.filter(Predicate.isString), Array.join("\n")),
    ),
    Option.filter((text) => text.length > 0),
  );

const outputText = (part: MemoryToolPart) => {
  if (part.state === "output-error") return partErrorText(part);

  const output = partOutput(part);

  if (Predicate.isString(output)) return output;

  const sections = pipe(
    [
      stringField(output, "diagnostic"),
      keyLinesText(output),
      pipe(
        stringField(output, "tail"),
        Option.orElse(() => stringField(output, "head")),
      ),
    ],
    Array.getSomes,
  );

  return Array.isNonEmptyReadonlyArray(sections)
    ? Array.join(sections, "\n")
    : (JSON.stringify(output) ?? "");
};

const clipTail = (text: string, limit: number) =>
  text.length <= limit
    ? text
    : `${TRUNCATION_MARKER}\n${text.slice(text.length - Math.max(limit - TRUNCATION_MARKER.length - 1, 0))}`;

export const renderToolEvidence = (part: MemoryToolPart, toolName: string) => {
  const command = pipe(
    stringField(partInput(part), "command"),
    Option.orElse(() => stringField(partOutput(part), "command")),
  );
  const cwd = pipe(
    stringField(partInput(part), "cwd"),
    Option.orElse(() => stringField(partOutput(part), "cwd")),
  );
  const exitCode = numberField(partOutput(part), "exitCode");
  const header = pipe(
    [
      Option.some(`[tool] ${toolName}`),
      Option.map(command, (value) => `[command] ${value}`),
      Option.map(cwd, (value) => `[cwd] ${value}`),
      Option.map(exitCode, (value) => `[exit ${value}]`),
    ],
    Array.getSomes,
    Array.join("\n"),
  );
  const body = clipTail(
    outputText(part).trim(),
    Math.max(MEMORY_EVIDENCE_PART_MAX_CHARS - header.length - 1, 0),
  );

  return body.length === 0 ? header : `${header}\n${body}`;
};
