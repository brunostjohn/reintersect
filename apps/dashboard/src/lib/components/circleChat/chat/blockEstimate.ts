import type { JSONContent } from "@tiptap/core";
import type { ChatMessageRow } from "$lib/components/circleChat/types";
import type { HostedIntegrationBlocks } from "$lib/components/editor/adapters/integrationBlockRows";
import {
  decodeIntegrationBlockAttrs,
  INTEGRATION_BLOCK,
  plainTextFromContent,
} from "@reintersect/tiptap/isomorphic";
import { Array, Either, Option } from "effect";
import { estimateBlockFallback, estimateBlockTree } from "./blockTreeEstimate";

const blockNodesOf = (content: JSONContent): ReadonlyArray<JSONContent> =>
  Array.flatMap(content.content ?? [], (node) =>
    node.type === INTEGRATION_BLOCK ? [node] : blockNodesOf(node),
  );

const hostedHeight = (blockId: string, hosted: HostedIntegrationBlocks | undefined) =>
  Option.orElse(
    Option.flatMap(
      Array.findFirst(hosted?.blocks ?? [], ({ id }) => id === blockId),
      ({ tree, audienceSlots }) => estimateBlockTree(tree, audienceSlots),
    ),
    () =>
      Option.flatMap(
        Array.findFirst(hosted?.mirrors ?? [], ({ id }) => id === blockId),
        ({ tree }) => estimateBlockTree(tree),
      ),
  );

const blockNodeHeight = (node: JSONContent, hosted: HostedIntegrationBlocks | undefined) =>
  Either.match(decodeIntegrationBlockAttrs(node.attrs), {
    onLeft: () => 0,
    onRight: ({ blockId, title, summary }) =>
      Option.getOrElse(hostedHeight(blockId, hosted), () => estimateBlockFallback(title, summary)),
  });

export interface ContentBlocksEstimate {
  readonly height: number;
  readonly textless: boolean;
}

export const estimateContentBlocks = (
  content: JSONContent | null,
  hosted: HostedIntegrationBlocks | undefined,
): Option.Option<ContentBlocksEstimate> => {
  const nodes = content === null ? [] : blockNodesOf(content);
  if (!Array.isNonEmptyReadonlyArray(nodes)) return Option.none();

  return Option.some({
    height: Array.reduce(nodes, 0, (total, node) => total + blockNodeHeight(node, hosted)),
    textless: Array.every(content?.content ?? [], ({ type }) => type === INTEGRATION_BLOCK),
  });
};

export const textBesideBlocks = ({
  content,
  plainText,
}: Pick<ChatMessageRow, "content" | "plainText">) =>
  content === null || Array.isEmptyReadonlyArray(blockNodesOf(content))
    ? plainText
    : plainTextFromContent({
        ...content,
        content: Array.filter(content.content ?? [], ({ type }) => type !== INTEGRATION_BLOCK),
      });
