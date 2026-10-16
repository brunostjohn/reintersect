import type { BlockUiIssue } from "./errors.ts";
import type { BlockUiNode, BlockUiPath } from "./types.ts";
import { Array, Match, Number, Option, pipe } from "effect";
import { blockUiDisplayName, isBlockUiComponent } from "./displayNames.ts";
import { BLOCK_UI_ROOT } from "./names.ts";

type IssueLike = Pick<BlockUiIssue, "path" | "message">;

const ORDINALS = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
];

const ordinalSuffix = (position: number) =>
  Match.value(position % 100).pipe(
    Match.when(Number.between({ minimum: 11, maximum: 13 }), () => "th"),
    Match.orElse((remainder) =>
      Option.getOrElse(Array.get(["th", "st", "nd", "rd"], remainder % 10), () => "th"),
    ),
  );

const ordinal = (position: number) =>
  Option.getOrElse(
    Array.get(ORDINALS, position - 1),
    () => `${position}${ordinalSuffix(position)}`,
  );

const chainAt = (node: BlockUiNode, path: BlockUiPath): ReadonlyArray<BlockUiNode> =>
  pipe(
    Option.liftPredicate(path, ([segment]) => segment === "content"),
    Option.flatMap(([, index]) =>
      Option.flatMap(Option.liftPredicate(index, Number.isNumber), (at) =>
        Array.get(node.content ?? [], at),
      ),
    ),
    Option.match({
      onNone: () => [node],
      onSome: (child) => [node, ...chainAt(child, path.slice(2))],
    }),
  );

const nodesOf = (node: BlockUiNode): ReadonlyArray<BlockUiNode> => [
  node,
  ...Array.flatMap(node.content ?? [], nodesOf),
];

const placeOf = (document: BlockUiNode, target: BlockUiNode) => {
  const peers = Array.filter(nodesOf(document), (node) => node.type === target.type);
  const name = blockUiDisplayName(target.type);
  const position = Option.getOrElse(
    Array.findFirstIndex(peers, (node) => node === target),
    () => 0,
  );

  return peers.length === 1 ? `the ${name}` : `the ${ordinal(position + 1)} ${name}`;
};

const locationOf = (document: BlockUiNode, path: BlockUiPath) =>
  pipe(
    Array.findLast(
      chainAt(document, path),
      (node) => node.type !== BLOCK_UI_ROOT && isBlockUiComponent(node.type),
    ),
    Option.match({
      onNone: () => "the block",
      onSome: (node) => placeOf(document, node),
    }),
  );

export const blockUiPathText = (path: BlockUiPath) =>
  Array.join(
    Array.map(path, (segment, index) =>
      Match.value(segment).pipe(
        Match.when(Match.number, (at) => `[${at}]`),
        Match.orElse((key) => (index === 0 ? key : `.${key}`)),
      ),
    ),
    "",
  );

export const blockUiIssueText = (document: BlockUiNode, { path, message }: IssueLike) =>
  Array.isEmptyReadonlyArray(path)
    ? message
    : `${message} (in ${locationOf(document, path)}, at ${blockUiPathText(path)})`;
