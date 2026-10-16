import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import { Array, Number, Option, Predicate } from "effect";

const atomText = (node: BlockUiNode) =>
  Option.getOrElse(
    Array.findFirst([node.attrs?.label, node.attrs?.name], Predicate.isString),
    () => "",
  );

export const plainTextOf = (node: BlockUiNode): string =>
  node.text ??
  (node.content === undefined
    ? atomText(node)
    : Array.join(Array.map(node.content, plainTextOf), ""));

const TEXTBLOCKS: ReadonlyArray<string> = ["paragraph", "heading", "codeBlock"];

const NEWLINE = /\n/gu;

const textblocksOf = (node: BlockUiNode): number =>
  Array.contains(TEXTBLOCKS, node.type)
    ? 1 + (plainTextOf(node).match(NEWLINE)?.length ?? 0)
    : Number.sumAll(Array.map(node.content ?? [], textblocksOf));

export const lineBreaksOf = (node: BlockUiNode) => Math.max(0, textblocksOf(node) - 1);
