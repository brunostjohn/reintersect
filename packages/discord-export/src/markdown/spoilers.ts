import type { BlockNode, InlineNode } from "./types.ts";
import { Array, Match } from "effect";
import { parseBlocks } from "./blocks.ts";

const inlineHidesText = (node: InlineNode): boolean =>
  Match.value(node).pipe(
    Match.when(
      { type: "styled" },
      ({ style, children }) => style === "spoiler" || Array.some(children, inlineHidesText),
    ),
    Match.when({ type: "link" }, ({ children }) => Array.some(children, inlineHidesText)),
    Match.orElse(() => false),
  );

const blockHidesText = (block: BlockNode): boolean =>
  Match.value(block).pipe(
    Match.discriminatorsExhaustive("type")({
      paragraph: ({ content }) => Array.some(content, inlineHidesText),
      heading: ({ content }) => Array.some(content, inlineHidesText),
      codeBlock: () => false,
      quote: ({ blocks }) => Array.some(blocks, blockHidesText),
      list: ({ items }) => Array.some(items, ({ content }) => Array.some(content, inlineHidesText)),
    }),
  );

export const hasDiscordSpoiler = (content: string) =>
  Array.some(parseBlocks(content), blockHidesText);
