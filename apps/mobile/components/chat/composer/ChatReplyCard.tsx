import type { ChatReplyTarget } from "@/components/chat/model/surface";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { CornerUpLeft, X } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { Presence } from "@/components/native/Presence";
import { haptics } from "@/lib/haptics";

const GLYPH_SIZE = 14;

const replyDetail = ({ snippet, attachmentCount }: ChatReplyTarget) => {
  if (snippet.trim() !== "") return snippet;
  if (attachmentCount > 0) {
    return m.circle_chat_composer_reply_attachments({ count: attachmentCount });
  }

  return "";
};

interface ReplyBodyProps {
  readonly target: ChatReplyTarget;
  readonly onClear: () => void;
}

const ReplyBody = ({ target, onClear }: ReplyBodyProps) => {
  const detail = replyDetail(target);

  return (
    <View testID="chatComposerReply">
      <View className="min-w-0 flex-row items-center pt-3 pr-1 pl-3">
        <View className="min-w-0 flex-1">
          <View className="h-5 min-w-0 flex-row items-center gap-1.5">
            <Icon icon={CornerUpLeft} size={GLYPH_SIZE} tone="secondary" />
            <Text
              numberOfLines={1}
              className="min-w-0 shrink font-medium font-sans text-foreground text-sm leading-5"
            >
              {m.circle_chat_composer_replying_to({ name: target.author.shortName })}
            </Text>
          </View>
          {detail === "" ? null : (
            <Text
              numberOfLines={1}
              className="mt-0.5 font-sans text-muted-foreground text-sm leading-5"
            >
              {detail}
            </Text>
          )}
        </View>
        <Pressable
          testID="chatComposerReplyClear"
          accessibilityRole="button"
          accessibilityLabel={m.circle_chat_composer_cancel_reply()}
          hitSlop={6}
          onPress={() => {
            haptics.select();
            onClear();
          }}
          className="ml-2 size-8 items-center justify-center rounded-full active:bg-muted"
        >
          <Icon icon={X} size={GLYPH_SIZE} tone="secondary" />
        </Pressable>
      </View>
      <View className="mt-2.5 h-px bg-border" />
    </View>
  );
};

export interface ChatReplyCardProps {
  readonly target: ChatReplyTarget | null;
  readonly onClear: () => void;
}

export const ChatReplyCard = ({ target, onClear }: ChatReplyCardProps) => (
  <Presence value={target}>{(shown) => <ReplyBody target={shown} onClear={onClear} />}</Presence>
);
