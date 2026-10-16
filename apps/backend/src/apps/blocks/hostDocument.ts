import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import {
  decodeIntegrationBlockAttrs,
  INTEGRATION_BLOCK,
  isQuoteNode,
} from "@reintersect/tiptap/isomorphic";
import { Array, Either, Option } from "effect";

const ownAtom = (node: JSONContent) =>
  node.type === INTEGRATION_BLOCK ? [Either.getRight(decodeIntegrationBlockAttrs(node.attrs))] : [];

export const integrationBlockAtomsOf = (
  node: JSONContent,
): ReadonlyArray<Option.Option<IntegrationBlockAttrs>> =>
  isQuoteNode(node)
    ? []
    : [...ownAtom(node), ...Array.flatMap(node.content ?? [], integrationBlockAtomsOf)];

interface Rewritten {
  readonly node: JSONContent;
  readonly next: number;
}

const rewriteNode = (
  node: JSONContent,
  attrs: ReadonlyArray<IntegrationBlockAttrs>,
  index: number,
): Rewritten => {
  if (isQuoteNode(node)) return { node, next: index };
  if (node.type === INTEGRATION_BLOCK) {
    return {
      node: Option.match(Array.get(attrs, index), {
        onNone: () => node,
        onSome: (replacement) => ({ ...node, attrs: { ...node.attrs, ...replacement } }),
      }),
      next: index + 1,
    };
  }

  const children = Array.reduce(
    node.content ?? [],
    { nodes: Array.empty<JSONContent>(), next: index },
    (rewritten, child) => {
      const next = rewriteNode(child, attrs, rewritten.next);

      return { nodes: [...rewritten.nodes, next.node], next: next.next };
    },
  );

  return {
    node: node.content === undefined ? node : { ...node, content: [...children.nodes] },
    next: children.next,
  };
};

export const rewriteIntegrationBlockAtoms = (
  content: JSONContent,
  attrs: ReadonlyArray<IntegrationBlockAttrs>,
) => rewriteNode(content, attrs, 0).node;
