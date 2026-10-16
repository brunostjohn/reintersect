import type { TextSpan } from "./findings";
import type { ScannedSource } from "./scan";
import type { SourceFile } from "./types";
import { Array, HashSet, Option, pipe } from "effect";
import { locate, warningFinding } from "./findings";
import { calleeBefore, enclosingOpener, matchesOf, scanSource } from "./scan";

const HANDLER_CALLEES = HashSet.make(
  "defineAction",
  "defineCommand",
  "defineEvent",
  "defineMessageAction",
  "defineRoute",
  "render",
);

const HANDLER_PROPERTY = /\b(?:handler|resolve|search)\s*:\s*$/u;

const EFFECT_FN = /\bEffect\.fn\b/gu;

const NAMED_EFFECT_FN = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*Effect\.fn\b/gu;

const isArgumentOfHandlerCall = (scanned: ScannedSource, index: number) =>
  pipe(
    enclosingOpener(scanned, index),
    Option.flatMap((opener) => calleeBefore(scanned, opener)),
    Option.exists((callee) => HashSet.has(HANDLER_CALLEES, callee)),
  );

const isHandlerPosition = (scanned: ScannedSource, index: number) =>
  HANDLER_PROPERTY.test(scanned.masked.slice(Math.max(0, index - 64), index)) ||
  isArgumentOfHandlerCall(scanned, index);

const namedHandlers = (scanned: ScannedSource) =>
  Array.filterMap(matchesOf(NAMED_EFFECT_FN, scanned.masked), ([, name]) =>
    Option.fromNullable(name),
  );

const usagesOf = (scanned: ScannedSource, name: string) =>
  Array.map(
    matchesOf(
      new RegExp(`(?<![\\w$.])${name.replaceAll("$", "\\$")}(?![\\w$])(?!\\s*=[^=>])`, "gu"),
      scanned.masked,
    ),
    ({ 0: text, index }): TextSpan => ({ start: index, end: index + text.length }),
  );

const handlerSites = (scanned: ScannedSource): ReadonlyArray<TextSpan> => [
  ...Array.map(matchesOf(EFFECT_FN, scanned.masked), ({ 0: text, index }) => ({
    start: index,
    end: index + text.length,
  })),
  ...Array.flatMap(namedHandlers(scanned), (name) => usagesOf(scanned, name)),
];

const fileFindings = (source: SourceFile) => {
  const scanned = scanSource(source);

  return pipe(
    handlerSites(scanned),
    Array.filter(({ start }) => isHandlerPosition(scanned, start)),
    Array.dedupeWith((left, right) => left.start === right.start),
    Array.map((span) =>
      warningFinding({
        code: "effect-fn-handler",
        message:
          "This handler is an Effect.fn. Effect.fn hides the handler's context, so ctx is typed as any.",
        hint: "Pass a generator instead: function* (ctx) { ... }",
        ...locate(source, span),
      }),
    ),
  );
};

export const effectFnFindings = (sources: ReadonlyArray<SourceFile>) =>
  Array.flatMap(
    Array.filter(sources, ({ text }) => text.includes("Effect.fn")),
    fileFindings,
  );
