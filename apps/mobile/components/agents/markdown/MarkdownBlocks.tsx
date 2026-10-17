import type { Token, Tokens } from "marked";
import type { RenderBlocks } from "./types";
import { cn, Text } from "@reintersect/ui-react-native";
import { memo, useContext, useEffect, useState } from "react";
import { View } from "react-native";
import Animated, { Easing, Keyframe } from "react-native-reanimated";
import { blockSightings } from "@/components/agents/transcript/sightings";
import { blockPath } from "./blockPath";
import { isMathToken, isMdxToken, lexAgentInline } from "./lexer";
import { MarkdownCodeBlock, MathBlock } from "./MarkdownCodeBlock";
import { isEmptyHtml, MarkdownHtml } from "./MarkdownHtml";
import { MarkdownInline } from "./MarkdownInline";
import { MarkdownList } from "./MarkdownList";
import { MarkdownParagraph } from "./MarkdownParagraph";
import { MarkdownTable } from "./MarkdownTable";
import { MdxBlock } from "./MdxBlock";
import { MermaidDiagram } from "./MermaidDiagram";
import {
  ArrivalScopeContext,
  BlockFreshContext,
  BlockPathContext,
  useStreamFade,
} from "./streamFade";

const HEADING_CLASSES: Readonly<Record<number, string>> = {
  1: "text-[22px] leading-[28px] font-semibold",
  2: "text-[20px] leading-[26px] font-semibold",
  3: "text-[17px] leading-[24px] font-semibold",
};

const SKIPPED_BLOCKS = new Set(["space", "def", "checkbox"]);

const BLOCK_ARRIVE_MS = 240;

const BLOCK_RISE_PX = 3;

const BLOCK_ARRIVE = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: BLOCK_RISE_PX }] },
  100: { opacity: 1, transform: [{ translateY: 0 }], easing: Easing.out(Easing.cubic) },
}).duration(BLOCK_ARRIVE_MS);

interface MarkdownBlockProps {
  token: Token;
  first: boolean;
}

const MarkdownBlockContent = ({ token, first }: MarkdownBlockProps) => {
  if (isMdxToken(token)) return <MdxBlock token={token} renderBlocks={renderBlocks} />;
  if (isMathToken(token)) return <MathBlock text={token.text} />;
  switch (token.type) {
    case "heading":
      return (
        <Text
          role="heading"
          aria-level={token.depth}
          className={cn(HEADING_CLASSES[token.depth] ?? "font-semibold", !first && "mt-3")}
        >
          <MarkdownInline tokens={token.tokens ?? []} />
        </Text>
      );
    case "paragraph":
    case "text":
      return <MarkdownParagraph tokens={(token.tokens ?? lexAgentInline(token.text)) as Token[]} />;
    case "html":
      return <MarkdownHtml text={token.text} renderBlocks={renderBlocks} />;
    case "code":
      return token.lang?.trim().toLowerCase() === "mermaid" ? (
        <MermaidDiagram code={token.text} />
      ) : (
        <MarkdownCodeBlock language={token.lang} code={token.text} />
      );
    case "blockquote":
      return (
        <View className="border-border border-l-[3px] pl-3">
          {renderBlocks(token.tokens ?? [])}
        </View>
      );
    case "list":
      return <MarkdownList token={token as Tokens.List} renderBlocks={renderBlocks} />;
    case "table":
      return <MarkdownTable token={token as Tokens.Table} />;
    case "hr":
      return <View className="my-1 h-px bg-border" />;
    default:
      return null;
  }
};

interface MarkdownBlocksProps {
  tokens: readonly Token[];
  className?: string;
  group?: string;
  testID?: string;
}

interface BlockArrivalProps {
  token: Token;
  index: number;
  group: string;
}

interface FreshLatch {
  readonly sighting: string | undefined;
  readonly fresh: boolean;
}

const BlockArrival = ({ token, index, group }: BlockArrivalProps) => {
  const streaming = useStreamFade();
  const scope = useContext(ArrivalScopeContext);
  const path = blockPath({ parent: useContext(BlockPathContext), group, index });
  const sighting = scope === undefined ? undefined : `${scope}${path}`;
  const latchOf = (): FreshLatch => ({
    sighting,
    fresh: streaming && (sighting === undefined || !blockSightings.has(sighting)),
  });
  const [latch, setLatch] = useState(latchOf);
  const current = latch.sighting === sighting ? latch : latchOf();
  const { fresh } = current;

  if (current !== latch) setLatch(current);

  useEffect(() => {
    if (sighting !== undefined) blockSightings.mark(sighting);
  }, [sighting]);

  const content = (
    <BlockPathContext.Provider value={path}>
      <BlockFreshContext.Provider value={fresh}>
        <MarkdownBlockContent token={token} first={index === 0} />
      </BlockFreshContext.Provider>
    </BlockPathContext.Provider>
  );

  if (!fresh) return content;
  return <Animated.View entering={BLOCK_ARRIVE}>{content}</Animated.View>;
};

const MarkdownBlock = memo(
  BlockArrival,
  (previous, next) =>
    previous.token.raw === next.token.raw &&
    previous.index === next.index &&
    previous.group === next.group,
);

const isRenderedBlock = (token: Token) =>
  !(SKIPPED_BLOCKS.has(token.type) || (token.type === "html" && isEmptyHtml(token.text)));

export const MarkdownBlocks = ({ tokens, className, group = "", testID }: MarkdownBlocksProps) => {
  const blocks = tokens.filter(isRenderedBlock);

  return (
    <View testID={testID} className={cn("gap-3", className)}>
      {blocks.map((token, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: parsed markdown blocks have no stable identity
        <MarkdownBlock key={`${token.type}-${index}`} token={token} index={index} group={group} />
      ))}
    </View>
  );
};

export const renderBlocks: RenderBlocks = (tokens, className, group) => (
  <MarkdownBlocks tokens={tokens} className={className} group={group} />
);
