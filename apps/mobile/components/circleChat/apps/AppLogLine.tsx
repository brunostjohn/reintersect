import type { NativeMenuItem } from "@/components/native/types";
import type { AppLogPlacement } from "./appLogPlacement";
import type { AppLogEvent } from "./types";
import { m } from "@reintersect/copy/messages";
import { TiptapContent } from "@reintersect/tiptap/react-native";
import { Text } from "@reintersect/ui-react-native";
import { Ellipsis } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { ChatActorAvatar } from "@/components/chat/rows/ChatActorAvatar";
import { ChatRowReactions } from "@/components/chat/rows/ChatRowReactions";
import { ChatTime } from "@/components/chat/rows/ChatTime";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { AppLogTopic } from "./AppLogTopic";

const ICON_SIZE = 16;

const LEAD = { paddingLeft: 22 };

const EXTRA_LEAD = { paddingLeft: 22, paddingRight: 44 };

const LINE_CLAMP = 2;

const BODY_TEXT_CLASS = "font-sans text-[13px] text-foreground leading-5";

export interface AppLogLineProps {
  event: AppLogEvent;
  placement: AppLogPlacement;
  expanded: boolean;
  focused: boolean;
  menuItems: ReadonlyArray<NativeMenuItem>;
  onPress: () => void;
  onOpen: () => void;
  onToggleFocus: () => void;
  onToggleReaction: (emoji: string, reacted: boolean) => void;
  onAddReaction: () => void;
}

export const AppLogLine = ({
  event,
  placement,
  expanded,
  focused,
  menuItems,
  onPress,
  onOpen,
  onToggleFocus,
  onToggleReaction,
  onAddReaction,
}: AppLogLineProps) => {
  const { thread } = event;
  const wrapped = expanded && !event.expandable;
  const bodyShown = expanded && event.expandable;

  return (
    <View className="rounded-md py-1 ps-2 pe-1">
      <View className="min-h-9 flex-row items-center gap-2">
        <View className="min-w-0 flex-1">
          <Pressable
            accessibilityRole={thread.moved ? "link" : "button"}
            accessibilityLabel={event.text === "" ? thread.title : undefined}
            accessibilityState={thread.moved ? undefined : { expanded }}
            onPress={onPress}
            className="min-w-0 flex-row items-start gap-1.5 active:opacity-70"
            testID="appLogText"
          >
            <View className="h-5 w-4 shrink-0 flex-row items-center">
              <ChatActorAvatar identity={event.identity} size={ICON_SIZE} />
            </View>
            <Text
              numberOfLines={wrapped ? undefined : LINE_CLAMP}
              className="min-w-0 flex-1 font-sans text-[13px] text-foreground/85 leading-5"
            >
              {placement.runStart ? (
                <Text className="font-medium font-sans text-[13px] text-foreground leading-5">
                  {`${event.name} `}
                </Text>
              ) : null}
              {event.text}
            </Text>
          </Pressable>
          <View className="mt-0.5 min-w-0 flex-row items-center gap-1.5" style={LEAD}>
            <ChatTime at={event.createdAt} className="text-[11px] tabular-nums leading-4" />
            {placement.showTopic ? (
              <>
                <Text
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                  className="shrink-0 font-sans text-[11px] text-muted-foreground leading-4"
                >
                  ·
                </Text>
                <AppLogTopic
                  thread={thread}
                  focused={focused}
                  onOpen={onOpen}
                  onToggleFocus={onToggleFocus}
                />
              </>
            ) : null}
          </View>
        </View>
        <NativeDropdown items={menuItems}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={m.circles_apps_log_row_actions()}
            hitSlop={4}
            className="size-9 shrink-0 items-center justify-center rounded-full active:bg-muted"
            testID="appLogRowMenu"
          >
            <Icon icon={Ellipsis} size={16} />
          </Pressable>
        </NativeDropdown>
      </View>
      {event.reactions.length > 0 || bodyShown ? (
        <View className="min-w-0" style={EXTRA_LEAD} testID="appLogExtra">
          <ChatRowReactions
            groups={event.reactions}
            onToggle={onToggleReaction}
            onAdd={onAddReaction}
          />
          {bodyShown ? (
            <View className="pt-1 pb-2" testID="appLogBody">
              <TiptapContent content={event.content} textClassName={BODY_TEXT_CLASS} />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};
