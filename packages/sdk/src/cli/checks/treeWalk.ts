import type { TreeNode } from "#testing/types";
import { Array, Option, Predicate, pipe } from "effect";

export const nodesOf = (node: TreeNode): ReadonlyArray<TreeNode> => [
  node,
  ...Array.flatMap(node.content ?? [], nodesOf),
];

export const attrOf = (node: TreeNode, key: string) => Option.fromNullable(node.attrs?.[key]);

export const stringAttr = (node: TreeNode, key: string) =>
  Option.filter(attrOf(node, key), Predicate.isString);

export const sectionHandle = (node: TreeNode, key: string) =>
  pipe(
    stringAttr(node, key),
    Option.filter((value) => value.startsWith("s:")),
    Option.map((value) => value.slice(2)),
  );
