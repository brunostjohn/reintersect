import { useState } from "react";
import { View } from "react-native";
import { ReadOnlyComposerGate } from "@/components/connect/ReadOnlyComposerGate";
import { KeyboardBar } from "@/components/KeyboardBar";
import { NextThreadButton, ViewReplyButton } from "@/components/posts/NextThreadButton";
import { ReplyInput } from "@/components/posts/ReplyInput";
import { TypingIndicator } from "@/components/TypingIndicator";
import { useKeyboardVisible } from "@/hooks/useKeyboardVisible";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";

const NEXT_THREAD_GAP = 16;

export interface ConversationComposerProps {
  postId: string;
  bottomInset: number;
  showNextThread: boolean;
  onNextThread: () => void;
  onViewSentReply?: () => void;
  onReplySent: (replyId: string, targetId: string | null) => void;
  onThreadTargetPress: () => void;
  onHeightChange: (height: number) => void;
}

export const ConversationComposer = ({
  postId,
  bottomInset,
  showNextThread,
  onNextThread,
  onViewSentReply,
  onReplySent,
  onThreadTargetPress,
  onHeightChange,
}: ConversationComposerProps) => {
  const scope = { kind: "post", postId } as const;
  const typing = useKeyboardVisible();
  const [replyContext, setReplyContext] = useState(false);
  const navigation = onViewSentReply ? (
    <ViewReplyButton onPress={onViewSentReply} />
  ) : (
    <NextThreadButton onPress={onNextThread} />
  );
  const showNavigation = onViewSentReply !== undefined || (showNextThread && !typing);
  const navigationRow = showNavigation && !replyContext;

  return (
    <KeyboardBar>
      <ScrollEdgeEffect edge="bottom" effect="hard" floating pointerEvents="box-none">
        <View
          className="px-3 pt-2"
          style={{ paddingBottom: bottomInset }}
          onLayout={(event) => onHeightChange(event.nativeEvent.layout.height)}
        >
          {navigationRow ? (
            <View className="flex-row items-end gap-2" style={{ marginBottom: NEXT_THREAD_GAP }}>
              <View className="min-w-0 flex-1">
                <TypingIndicator scope={scope} className="ml-1" />
              </View>
              {navigation}
            </View>
          ) : (
            <TypingIndicator scope={scope} className="mb-1.5 ml-1" />
          )}
          <ReadOnlyComposerGate>
            <ReplyInput
              onContextChange={setReplyContext}
              onSent={onReplySent}
              onThreadTargetPress={onThreadTargetPress}
              contextTrailing={showNavigation ? navigation : null}
            />
          </ReadOnlyComposerGate>
        </View>
      </ScrollEdgeEffect>
    </KeyboardBar>
  );
};
