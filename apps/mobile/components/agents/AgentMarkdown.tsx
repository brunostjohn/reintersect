import { TextClassContext } from "@reintersect/ui-react-native";
import { useMemo } from "react";
import { lexAgentMarkdown } from "@/components/agents/markdown/lexer";
import { MarkdownBlocks } from "@/components/agents/markdown/MarkdownBlocks";
import { StreamFadeContext } from "@/components/agents/markdown/streamFade";

const TONE_CLASSES = {
  reading: "text-[17px] leading-[25px]",
  secondary: "text-[15px] leading-[22px] text-muted-foreground",
  compact: "text-[13px] leading-[19px] text-muted-foreground",
} as const;

interface AgentMarkdownProps {
  content: string;
  tone?: keyof typeof TONE_CLASSES;
  streaming?: boolean;
}

export const AgentMarkdown = ({ content, tone, streaming = false }: AgentMarkdownProps) => {
  const tokens = useMemo(() => lexAgentMarkdown(content), [content]);
  const blocks = (
    <StreamFadeContext.Provider value={streaming}>
      <MarkdownBlocks tokens={tokens} testID="agentMarkdown" />
    </StreamFadeContext.Provider>
  );

  if (tone === undefined) return blocks;
  return <TextClassContext.Provider value={TONE_CLASSES[tone]}>{blocks}</TextClassContext.Provider>;
};
