import type { SharedValue } from "react-native-reanimated";
import { View } from "react-native";
import { useCircleConnectionState } from "@/components/connect/circleConnectionContext";
import { ReadOnlyComposerGate } from "@/components/connect/ReadOnlyComposerGate";
import { FORMATTING_BAR_SPACE } from "@/components/editor/EnrichedEditor";
import {
  KeyboardBar,
  useKeyboardBarDocked,
  useSoftKeyboardVisible,
} from "@/components/KeyboardBar";
import { NextThreadButton, ViewReplyButton } from "@/components/posts/NextThreadButton";
import { ReplyInput } from "@/components/posts/ReplyInput";
import { TypingIndicator } from "@/components/TypingIndicator";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";

const NEXT_THREAD_LIFT = 8;

export interface ConversationComposerProps {
  postId: string;
  bottomInset: number;
  showNextThread: boolean;
  nextThreadProgress: SharedValue<number>;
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
  nextThreadProgress,
  onNextThread,
  onViewSentReply,
  onReplySent,
  onThreadTargetPress,
  onHeightChange,
}: ConversationComposerProps) => {
  const scope = { kind: "post", postId } as const;
  const keyboardVisible = useSoftKeyboardVisible();
  const docked = useKeyboardBarDocked();
  const { readOnly } = useCircleConnectionState();
  const formattingSpace = readOnly ? 0 : FORMATTING_BAR_SPACE;
  const typing = keyboardVisible || docked;

  return (
    <KeyboardBar accessorySpace={formattingSpace}>
      <View
        pointerEvents="box-none"
        className="flex-row justify-end px-3"
        style={{ marginBottom: NEXT_THREAD_LIFT }}
      >
        <NextThreadButton
          progress={nextThreadProgress}
          enabled={showNextThread && !typing && onViewSentReply === undefined}
          onPress={onNextThread}
        />
        <View pointerEvents="box-none" className="absolute right-3 bottom-0">
          <ViewReplyButton onPress={onViewSentReply} />
        </View>
      </View>
      <ScrollEdgeEffect edge="bottom" floating pointerEvents="box-none">
        <View
          className="px-3 pt-2"
          style={{ paddingBottom: bottomInset }}
          onLayout={(event) => onHeightChange(event.nativeEvent.layout.height - formattingSpace)}
        >
          <TypingIndicator scope={scope} reserved className="mb-1.5 ml-1" />
          <ReadOnlyComposerGate>
            <ReplyInput onSent={onReplySent} onThreadTargetPress={onThreadTargetPress} />
          </ReadOnlyComposerGate>
        </View>
      </ScrollEdgeEffect>
    </KeyboardBar>
  );
};
