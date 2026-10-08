import type { RenderBlocks } from "./types";
import { AGENT_RENDERED_MDX_TAGS } from "@reintersect/background-jobs/ai/markdown";
import { Text } from "@reintersect/ui-react-native";
import { lexAgentInline, lexAgentMarkdown } from "./lexer";
import { MarkdownInline } from "./MarkdownInline";

const MDX_TAG_MARKUP = new RegExp(
  `</?(?:${AGENT_RENDERED_MDX_TAGS.map(({ name }) => name).join("|")})\\b[^>]*>?`,
  "g",
);

interface MarkdownHtmlProps {
  text: string;
  renderBlocks: RenderBlocks;
}

export const MarkdownHtml = ({ text, renderBlocks }: MarkdownHtmlProps) => {
  const stripped = text.replace(MDX_TAG_MARKUP, "").trim();
  if (stripped.length === 0) return null;
  if (stripped !== text.trim()) return renderBlocks(lexAgentMarkdown(stripped));

  return (
    <Text>
      <MarkdownInline tokens={lexAgentInline(stripped)} />
    </Text>
  );
};
