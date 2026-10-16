import type { BlockUiNodeShape } from "./contentModel.ts";
import { Array, HashMap, HashSet, Match, Option, pipe, String } from "effect";
import { memoExtension } from "#isomorphic/memoExtension.ts";
import { BLOCK_UI_NODE_SHAPES } from "./contentModel.ts";

export type ContentExpr =
  | { readonly _tag: "Never" }
  | { readonly _tag: "Done" }
  | { readonly _tag: "Node"; readonly type: string }
  | { readonly _tag: "Choice"; readonly exprs: ReadonlyArray<ContentExpr> }
  | { readonly _tag: "Seq"; readonly head: ContentExpr; readonly tail: ContentExpr }
  | {
      readonly _tag: "Repeat";
      readonly expr: ContentExpr;
      readonly min: number;
      readonly max: number;
    };

export interface BlockUiContentType {
  readonly expr: ContentExpr;
  readonly inline: boolean;
  readonly textblock: boolean;
  readonly marks: boolean;
}

interface Parsed {
  readonly expr: ContentExpr;
  readonly at: number;
}

interface ParseContext {
  readonly tokens: ReadonlyArray<string>;
  readonly resolve: (name: string) => ContentExpr;
}

const NEVER: ContentExpr = { _tag: "Never" };
const DONE: ContentExpr = { _tag: "Done" };
const TOKEN = /\w+|[^\s\w]/gu;
const SEQUENCE_ENDS = HashSet.make("", ")", "|");

const choice = (exprs: ReadonlyArray<ContentExpr>): ContentExpr => {
  const live = pipe(
    Array.flatMap(exprs, (expr) => (expr._tag === "Choice" ? expr.exprs : [expr])),
    Array.filter((expr) => expr._tag !== "Never"),
  );

  return Array.match(live, {
    onEmpty: () => NEVER,
    onNonEmpty: (alternatives) =>
      alternatives.length === 1 ? alternatives[0] : { _tag: "Choice", exprs: alternatives },
  });
};

const seq = (head: ContentExpr, tail: ContentExpr): ContentExpr =>
  Match.value([head._tag, tail._tag] as const).pipe(
    Match.when(
      ([first, rest]) => first === "Never" || rest === "Never",
      () => NEVER,
    ),
    Match.when(
      ([first]) => first === "Done",
      () => tail,
    ),
    Match.when(
      ([, rest]) => rest === "Done",
      () => head,
    ),
    Match.orElse((): ContentExpr => ({ _tag: "Seq", head, tail })),
  );

const repeat = (expr: ContentExpr, min: number, max: number): ContentExpr =>
  Match.value(expr).pipe(
    Match.when(
      () => max === 0,
      () => DONE,
    ),
    Match.when({ _tag: "Never" }, () => (min === 0 ? DONE : NEVER)),
    Match.when({ _tag: "Done" }, () => DONE),
    Match.when(
      () => min === 1 && max === 1,
      () => expr,
    ),
    Match.orElse((): ContentExpr => ({ _tag: "Repeat", expr, min, max })),
  );

export const nullable = (expr: ContentExpr): boolean =>
  Match.value(expr).pipe(
    Match.tagsExhaustive({
      Never: () => false,
      Done: () => true,
      Node: () => false,
      Choice: ({ exprs }) => Array.some(exprs, nullable),
      Seq: ({ head, tail }) => nullable(head) && nullable(tail),
      Repeat: ({ expr: repeated, min }) => min === 0 || nullable(repeated),
    }),
  );

export const derive = (expr: ContentExpr, type: string): ContentExpr =>
  Match.value(expr).pipe(
    Match.tagsExhaustive({
      Never: () => NEVER,
      Done: () => NEVER,
      Node: (node) => (node.type === type ? DONE : NEVER),
      Choice: ({ exprs }) => choice(Array.map(exprs, (alternative) => derive(alternative, type))),
      Seq: ({ head, tail }) =>
        choice([seq(derive(head, type), tail), nullable(head) ? derive(tail, type) : NEVER]),
      Repeat: ({ expr: repeated, min, max }) =>
        seq(derive(repeated, type), repeat(repeated, Math.max(min - 1, 0), max - 1)),
    }),
  );

export const canMatch = (expr: ContentExpr) => expr._tag !== "Never";

const startTypes = (expr: ContentExpr): ReadonlyArray<string> =>
  Match.value(expr).pipe(
    Match.tagsExhaustive({
      Never: () => [],
      Done: () => [],
      Node: ({ type }) => [type],
      Choice: ({ exprs }) => Array.flatMap(exprs, startTypes),
      Seq: ({ head, tail }) => [...startTypes(head), ...(nullable(head) ? startTypes(tail) : [])],
      Repeat: ({ expr: repeated }) => startTypes(repeated),
    }),
  );

export const nextTypes = (expr: ContentExpr) => Array.dedupe(startTypes(expr));

const tokenAt = ({ tokens }: ParseContext, at: number) =>
  Option.getOrElse(Array.get(tokens, at), () => "");

const parseRange = (context: ParseContext, { expr, at }: Parsed): Parsed => {
  const min = Number.parseInt(tokenAt(context, at + 1), 10);

  if (tokenAt(context, at + 2) !== ",") return { expr: repeat(expr, min, min), at: at + 3 };
  if (tokenAt(context, at + 3) === "}") return { expr: repeat(expr, min, Infinity), at: at + 4 };
  return {
    expr: repeat(expr, min, Number.parseInt(tokenAt(context, at + 3), 10)),
    at: at + 5,
  };
};

const parseRepeat = (context: ParseContext, parsed: Parsed): Parsed => {
  const next = (expr: ContentExpr) => parseRepeat(context, { expr, at: parsed.at + 1 });

  return Match.value(tokenAt(context, parsed.at)).pipe(
    Match.when("+", () => next(repeat(parsed.expr, 1, Infinity))),
    Match.when("*", () => next(repeat(parsed.expr, 0, Infinity))),
    Match.when("?", () => next(repeat(parsed.expr, 0, 1))),
    Match.when("{", () => parseRepeat(context, parseRange(context, parsed))),
    Match.orElse(() => parsed),
  );
};

const parseAtom = (context: ParseContext, at: number): Parsed => {
  const token = tokenAt(context, at);

  if (token !== "(") return { expr: context.resolve(token), at: at + 1 };

  const inner = parseChoice(context, at + 1);

  return { expr: inner.expr, at: inner.at + 1 };
};

const parseSequence = (context: ParseContext, at: number): Parsed => {
  const head = parseRepeat(context, parseAtom(context, at));

  if (HashSet.has(SEQUENCE_ENDS, tokenAt(context, head.at))) return head;

  const tail = parseSequence(context, head.at);

  return { expr: seq(head.expr, tail.expr), at: tail.at };
};

const parseChoice = (context: ParseContext, at: number): Parsed => {
  const first = parseSequence(context, at);

  if (tokenAt(context, first.at) !== "|") return first;

  const rest = parseChoice(context, first.at + 1);

  return { expr: choice([first.expr, rest.expr]), at: rest.at };
};

const groupsOf = ({ group }: BlockUiNodeShape) =>
  group === undefined ? [] : String.split(group, " ");

const resolveName = (name: string): ContentExpr =>
  choice(
    Array.filterMap(BLOCK_UI_NODE_SHAPES, ([type, shape]) =>
      type === name || Array.contains(groupsOf(shape), name)
        ? Option.some<ContentExpr>({ _tag: "Node", type })
        : Option.none(),
    ),
  );

const exprOf = ({ content }: BlockUiNodeShape) =>
  content === undefined
    ? DONE
    : parseChoice(
        {
          tokens: Array.map(Array.fromIterable(content.matchAll(TOKEN)), ([token]) => token),
          resolve: resolveName,
        },
        0,
      ).expr;

export const blockUiContentModel = memoExtension(() => {
  const inlineTypes = HashSet.fromIterable(
    Array.filterMap(BLOCK_UI_NODE_SHAPES, ([type, { inline }]) =>
      inline === true ? Option.some(type) : Option.none(),
    ),
  );

  return HashMap.fromIterable(
    Array.map(BLOCK_UI_NODE_SHAPES, ([type, shape]): readonly [string, BlockUiContentType] => {
      const expr = exprOf(shape);
      const inline = shape.inline === true;
      const inlineContent = Option.exists(Array.head(nextTypes(expr)), (next) =>
        HashSet.has(inlineTypes, next),
      );

      return [
        type,
        {
          expr,
          inline,
          textblock: !inline && inlineContent,
          marks: shape.marks === undefined && inlineContent,
        },
      ];
    }),
  );
});
