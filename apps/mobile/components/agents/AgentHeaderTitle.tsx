import { BODY_EMOJI_LINE_HEIGHT } from "@reintersect/ui-react-native";
import { Stack } from "expo-router";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { conversationDisplayTitle } from "@/components/agents/agentConversationMeta";
import { LiveBlobatar } from "@/components/Blobatar";
import { WordFitText } from "@/components/WordFitText";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";

const HEADER_SIDE_RESERVE = 108;
const HEADER_ACTION_WIDTH = 44;
const TITLE_MAX_WIDTH = 256;

interface TitleViewProps {
  conversationId: string;
  title: string;
  generating: boolean;
  trailingActions: number;
}

const TitleView = ({ conversationId, title, generating, trailingActions }: TitleViewProps) => {
  const { width } = useWindowDimensions();

  return (
    <View
      testID="agentConversationTitle"
      accessible
      accessibilityRole="header"
      accessibilityLabel={title}
      className="flex-row items-center gap-2"
      style={{
        maxWidth: Math.min(
          TITLE_MAX_WIDTH,
          width - HEADER_SIDE_RESERVE - HEADER_ACTION_WIDTH * trailingActions,
        ),
      }}
    >
      <ScrollEdgeEffect floating pointerEvents="none" style={StyleSheet.absoluteFill} />
      <LiveBlobatar id={conversationId} size={28} active={generating} />
      <WordFitText
        text={conversationDisplayTitle(title)}
        numberOfLines={1}
        containerClassName="min-w-0 shrink"
        className="text-headline"
        style={{ lineHeight: BODY_EMOJI_LINE_HEIGHT }}
      />
    </View>
  );
};

export interface AgentHeaderTitleProps {
  conversationId: string | undefined;
  title: string;
  generating: boolean;
  trailingActions?: number;
}

export const AgentHeaderTitle = ({
  conversationId,
  title,
  generating,
  trailingActions = 1,
}: AgentHeaderTitleProps) => (
  <Stack.Screen
    options={{
      headerShown: true,
      title,
      headerTitle:
        conversationId === undefined
          ? undefined
          : () => (
              <TitleView
                conversationId={conversationId}
                title={title}
                generating={generating}
                trailingActions={trailingActions}
              />
            ),
    }}
  />
);
