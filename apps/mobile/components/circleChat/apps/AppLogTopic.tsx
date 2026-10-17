import type { AppLogThread } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { cn, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { postCounts } from "@reintersect/zero/helpers";
import { ChevronRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";
import { useAppLogContext } from "./appLogContext";

const CHEVRON_SIZE = 12;

export interface AppLogTopicProps {
  thread: AppLogThread;
  focused: boolean;
  onOpen: () => void;
  onToggleFocus: () => void;
}

export const AppLogTopic = ({ thread, focused, onOpen, onToggleFocus }: AppLogTopicProps) => {
  const { teamId } = useAppLogContext();
  const [conversation] = useQuery(
    !thread.moved && queries.appStreams.conversationByPostId({ teamId, postId: thread.id }),
  );

  if (thread.moved) {
    return (
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={m.circle_chat_label_open({ title: thread.title })}
        hitSlop={{ top: 8, bottom: 8 }}
        onPress={guardMenuPress(onOpen)}
        className="h-5 min-w-0 shrink flex-row items-center gap-0.5 rounded-full border border-border/70 ps-2 pe-1 active:bg-muted/50"
        testID="appLogTopicConversation"
      >
        <Text
          numberOfLines={1}
          className="min-w-0 shrink font-medium font-sans text-[11px] text-muted-foreground leading-none"
        >
          {thread.title}
        </Text>
        <View className="opacity-70">
          <Icon icon={ChevronRight} size={CHEVRON_SIZE} />
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        conversation === undefined
          ? thread.title
          : m.circles_apps_log_topic_label({
              title: thread.title,
              count: postCounts(conversation).appEventCount,
            })
      }
      accessibilityState={{ selected: focused }}
      hitSlop={{ top: 8, bottom: 8 }}
      onPress={guardMenuPress(() => {
        haptics.select();
        onToggleFocus();
      })}
      className="h-5 min-w-0 shrink flex-row items-center active:opacity-70"
      testID="appLogTopicTag"
    >
      <Text
        numberOfLines={1}
        className={cn(
          "min-w-0 shrink font-sans text-[11px] leading-none",
          focused ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {thread.title}
      </Text>
    </Pressable>
  );
};
