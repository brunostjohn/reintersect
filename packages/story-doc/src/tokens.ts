import type { Fragment, Mark, Node } from "@tiptap/pm/model";
import { STORY_ANCHOR_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Either, Option } from "effect";
import diff from "fast-diff";
import { stringify } from "fast-json-stable-hash";
import { anchorKindOf } from "./anchors.ts";
import { MAX_ALIGNED_KEYS } from "./constants.ts";

export interface TextToken {
  readonly _tag: "Text";
  readonly text: string;
  readonly marks: ReadonlyArray<Mark>;
}

export interface AtomToken {
  readonly _tag: "Atom";
  readonly node: Node;
}

export type InlineToken = TextToken | AtomToken;

export interface EqualRun {
  readonly _tag: "Equal";
  readonly base: number;
  readonly next: number;
  readonly length: number;
}

export interface ChangeRun {
  readonly _tag: "Change";
  readonly base: number;
  readonly baseLength: number;
  readonly next: number;
  readonly nextLength: number;
}

export type AlignmentRun = EqualRun | ChangeRun;

type DiffOperation = -1 | 0 | 1;

interface DiffEntry {
  readonly operation: DiffOperation;
  readonly base: number;
  readonly next: number;
  readonly length: number;
}

const SURROGATE_START = 0xd8_00;

const SURROGATE_COUNT = 0x8_00;

const ENCODING_CAPACITY = 0x1_00_00 - SURROGATE_COUNT;

export const isAnchorNode = (node: Node) => Option.isSome(anchorKindOf(node));

export const containsAnchor = (node: Node): boolean =>
  isAnchorNode(node) || Array.some(node.children, containsAnchor);

export const anchorKey = (node: Node) => `a:${node.attrs[STORY_ANCHOR_ID_ATTR]}`;

export const stableKey = (value: unknown) =>
  Either.getOrElse(
    Either.try(() => stringify(value)),
    () => String(JSON.stringify(value)),
  );

export const fixedPointGaps = (fixed: ReadonlyArray<number>, length: number) =>
  Array.zip([0, ...Array.map(fixed, (index) => index + 1)], [...fixed, length]);

export const tokenize = (content: Fragment) =>
  Array.flatMap(
    content.content,
    (node): ReadonlyArray<InlineToken> =>
      node.isText
        ? Array.map(
            Array.fromIterable(node.textContent),
            (text) => ({ _tag: "Text", text, marks: node.marks }) satisfies TextToken,
          )
        : [{ _tag: "Atom", node }],
  );

export const isAnchorToken = (token: InlineToken): token is AtomToken =>
  token._tag === "Atom" && isAnchorNode(token.node);

export const tokenSize = (token: InlineToken) =>
  token._tag === "Text" ? token.text.length : token.node.nodeSize;

export const tokenMarks = (token: InlineToken) =>
  token._tag === "Text" ? token.marks : token.node.marks;

export const tokenKey = (token: InlineToken) =>
  token._tag === "Text"
    ? `t${token.text}`
    : `a${token.node.type.name}:${stableKey(token.node.attrs)}:${stableKey(token.node.content.toJSON())}`;

const codeUnit = (index: number) =>
  String.fromCharCode(index < SURROGATE_START ? index : index + SURROGATE_COUNT);

const encodeKeys = (base: ReadonlyArray<string>, next: ReadonlyArray<string>) => {
  const alphabet = new Map(
    Array.map(
      Array.fromIterable(new Set([...base, ...next])),
      (key, index) => [key, codeUnit(index)] as const,
    ),
  );
  const encode = (keys: ReadonlyArray<string>) =>
    Array.join(
      Array.map(keys, (key) => alphabet.get(key) ?? ""),
      "",
    );

  return Option.map(
    Option.liftPredicate(alphabet, (entries) => entries.size <= ENCODING_CAPACITY),
    () => ({ base: encode(base), next: encode(next) }),
  );
};

const wholeChange = (baseLength: number, nextLength: number): ChangeRun => ({
  _tag: "Change",
  base: 0,
  baseLength,
  next: 0,
  nextLength,
});

const toRun = (group: Array.NonEmptyReadonlyArray<DiffEntry>): AlignmentRun => {
  const head = Array.headNonEmpty(group);
  const lengthOf = (operation: DiffOperation) =>
    Array.reduce(group, 0, (total, entry) =>
      entry.operation === operation ? total + entry.length : total,
    );

  if (head.operation === diff.EQUAL) {
    return { _tag: "Equal", base: head.base, next: head.next, length: head.length };
  }

  return {
    _tag: "Change",
    base: head.base,
    baseLength: lengthOf(diff.DELETE),
    next: head.next,
    nextLength: lengthOf(diff.INSERT),
  };
};

const diffEntries = (base: string, next: string) =>
  Array.mapAccum(diff(base, next), { base: 0, next: 0 }, (cursor, [operation, text]) => [
    {
      base: operation === diff.INSERT ? cursor.base : cursor.base + text.length,
      next: operation === diff.DELETE ? cursor.next : cursor.next + text.length,
    },
    { operation, base: cursor.base, next: cursor.next, length: text.length } satisfies DiffEntry,
  ])[1];

export const keysAlignable = (baseLength: number, nextLength: number) =>
  baseLength + nextLength <= MAX_ALIGNED_KEYS;

export const alignKeys = (
  base: ReadonlyArray<string>,
  next: ReadonlyArray<string>,
): ReadonlyArray<AlignmentRun> =>
  Option.match(keysAlignable(base.length, next.length) ? encodeKeys(base, next) : Option.none(), {
    onNone: () => [wholeChange(base.length, next.length)],
    onSome: (encoded) =>
      Array.match(diffEntries(encoded.base, encoded.next), {
        onEmpty: () => [],
        onNonEmpty: (entries) =>
          Array.map(
            Array.groupWith(
              entries,
              (head, entry) => head.operation !== diff.EQUAL && entry.operation !== diff.EQUAL,
            ),
            toRun,
          ),
      }),
  });
