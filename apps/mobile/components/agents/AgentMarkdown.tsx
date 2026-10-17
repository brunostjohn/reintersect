import { TextClassContext } from "@reintersect/ui-react-native";
import { useMemo, useState } from "react";
import { useReducedMotion } from "react-native-reanimated";
import { lexSettledMarkdown } from "@/components/agents/markdown/lexCache";
import { MarkdownBlocks } from "@/components/agents/markdown/MarkdownBlocks";
import { ArrivalScopeContext, StreamFadeContext } from "@/components/agents/markdown/streamFade";
import { createStreamLexer } from "@/components/agents/markdown/streamLexer";

const TONE_CLASSES = {
  reading: "text-[17px] leading-[25px]",
  secondary: "text-[15px] leading-[22px] text-muted-foreground",
  compact: "text-[13px] leading-[19px] text-muted-foreground",
} as const;

interface AgentMarkdownProps {
  content: string;
  tone?: keyof typeof TONE_CLASSES;
  streaming?: boolean;
  arrivalScope?: string;
}

export const AgentMarkdown = ({
  content,
  tone,
  streaming = false,
  arrivalScope,
}: AgentMarkdownProps) => {
  const reduceMotion = useReducedMotion();
  const [lexStreamed] = useState(createStreamLexer);
  const tokens = useMemo(
    () => (streaming ? lexStreamed(content) : lexSettledMarkdown(content)),
    [content, streaming, lexStreamed],
  );
  const blocks = (
    <StreamFadeContext.Provider value={streaming && !reduceMotion}>
      <ArrivalScopeContext.Provider value={arrivalScope}>
        <MarkdownBlocks tokens={tokens} testID="agentMarkdown" />
      </ArrivalScopeContext.Provider>
    </StreamFadeContext.Provider>
  );

  if (tone === undefined) return blocks;
  return <TextClassContext.Provider value={TONE_CLASSES[tone]}>{blocks}</TextClassContext.Provider>;
};
