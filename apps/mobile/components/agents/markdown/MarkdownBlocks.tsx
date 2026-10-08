import type { Token, Tokens } from "marked";
import type { RenderBlocks } from "./types";
import { cn, Text } from "@reintersect/ui-react-native";
import { memo } from "react";
import { View } from "react-native";
import { isMathToken, isMdxToken, lexAgentInline } from "./lexer";
import { MarkdownCodeBlock, MathBlock } from "./MarkdownCodeBlock";
import { MarkdownHtml } from "./MarkdownHtml";
import { MarkdownInline } from "./MarkdownInline";
import { MarkdownList } from "./MarkdownList";
import { MarkdownParagraph } from "./MarkdownParagraph";
import { MarkdownTable } from "./MarkdownTable";
import { MdxBlock } from "./MdxBlock";
import { MermaidDiagram } from "./MermaidDiagram";

const HEADING_CLASSES: Readonly<Record<number, string>> = {
  1: "text-[22px] leading-[28px] font-semibold",
  2: "text-[20px] leading-[26px] font-semibold",
  3: "text-[17px] leading-[24px] font-semibold",
};

const SKIPPED_BLOCKS = new Set(["space", "def", "checkbox"]);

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

const MarkdownBlock = memo(
  MarkdownBlockContent,
  (previous, next) => previous.token.raw === next.token.raw && previous.first === next.first,
);

interface MarkdownBlocksProps {
  tokens: readonly Token[];
  className?: string;
  testID?: string;
}

export const MarkdownBlocks = ({ tokens, className, testID }: MarkdownBlocksProps) => {
  const blocks = tokens.filter((token) => !SKIPPED_BLOCKS.has(token.type));

  return (
    <View testID={testID} className={cn("gap-3", className)}>
      {blocks.map((token, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: parsed markdown blocks have no stable identity
        <MarkdownBlock key={`${token.type}-${index}`} token={token} first={index === 0} />
      ))}
    </View>
  );
};

export const renderBlocks: RenderBlocks = (tokens, className) => (
  <MarkdownBlocks tokens={tokens} className={className} />
);
