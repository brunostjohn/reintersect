import type {
  ChatComposerDraftTarget,
  ChatComposerLayout,
} from "@/components/chat/composer/ChatComposer";
import type { ChatReplyTarget, ChatSurface } from "@/components/chat/model/surface";
import type { AgreedNudgeCardProps } from "@/components/circleChat/machine/AgreedNudgeCard";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { ChatComposer } from "@/components/chat/composer/ChatComposer";
import { AgreedNudgeCard } from "@/components/circleChat/machine/AgreedNudgeCard";
import { Presence } from "@/components/native/Presence";

export const circleChatComposerDraft = (teamId: string): ChatComposerDraftTarget => ({
  scope: "circleChat",
  targetId: teamId,
  teamId,
});

export interface CircleChatComposerBarProps {
  readonly teamId: string;
  readonly circleName: string;
  readonly peeking: boolean;
  readonly surface: ChatSurface;
  readonly nudge: AgreedNudgeCardProps;
  readonly replyTarget: ChatReplyTarget | null;
  readonly onClearReply: () => void;
  readonly focusRequest: number | undefined;
  readonly onPressIn: () => void;
  readonly onSent: (messageId: string) => void;
  readonly onHeightChange: (layout: ChatComposerLayout) => void;
}

const CircleChatComposerBarView = ({
  teamId,
  circleName,
  peeking,
  surface,
  nudge,
  replyTarget,
  onClearReply,
  focusRequest,
  onPressIn,
  onSent,
  onHeightChange,
}: CircleChatComposerBarProps) => {
  const named = circleName !== "";

  const notePressIn = () => {
    onPressIn();

    return false;
  };

  return (
    <View
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
      onStartShouldSetResponderCapture={notePressIn}
    >
      <ChatComposer
        surface={surface}
        draft={circleChatComposerDraft(teamId)}
        placeholder={
          named
            ? m.circle_chat_composer_placeholder({ circle: circleName })
            : m.circle_chat_composer_placeholder_unnamed()
        }
        replyTo={replyTarget}
        onClearReply={onClearReply}
        above={<AgreedNudgeCard {...nudge} />}
        footer={
          <Presence value={peeking && named ? circleName : null}>
            {(circle) => (
              <View className="px-3 pt-1.5">
                <Text testID="circlePeekHint" className="text-muted-foreground text-xs">
                  {m.circles_peek_hint({ circle })}
                </Text>
              </View>
            )}
          </Presence>
        }
        focusRequest={focusRequest}
        onSent={onSent}
        onHeightChange={onHeightChange}
      />
    </View>
  );
};

export const CircleChatComposerBar = memo(CircleChatComposerBarView);
