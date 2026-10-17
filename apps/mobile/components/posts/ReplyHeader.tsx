import type { NativeContextMenuItem } from "@/components/native/NativeContextMenu";
import type { Reply } from "@/components/posts/postContext";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Ellipsis, Reply as ReplyGlyph } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { InternalReplyMarker } from "@/components/connect/InternalReplyMarker";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { AuthorAvatar, AuthorChip, authorName } from "@/components/posts/AuthorIdentity";
import { useTimestamp } from "@/hooks/useTimestamp";

const ACTION_HIT_SLOP = 8;

interface ReplyActionsProps {
  isSubreply: boolean;
  menuItems: NativeContextMenuItem[];
  menuTitle: string;
  onReply: () => void;
}

const ReplyActions = ({ isSubreply, menuItems, menuTitle, onReply }: ReplyActionsProps) => {
  const writable = useCircleWritable();

  return (
    <View className="-my-0.5 -mr-1.5 ml-auto flex-row items-center">
      {writable ? (
        <Pressable
          testID="replyInThreadButton"
          accessibilityRole="button"
          accessibilityLabel={isSubreply ? m.circles_reply_to_thread() : m.common_actions_reply()}
          onPress={guardMenuPress(onReply)}
          hitSlop={ACTION_HIT_SLOP}
          className="size-7 items-center justify-center rounded-full active:bg-muted"
        >
          <Icon icon={ReplyGlyph} size={16} tone="secondary" />
        </Pressable>
      ) : null}
      {menuItems.length > 0 ? (
        <NativeDropdown items={menuItems} label={menuTitle}>
          <View
            testID="replyMoreOptions"
            accessibilityRole="button"
            accessibilityLabel={m.common_a11y_more_options()}
            className="size-7 items-center justify-center rounded-full"
          >
            <Icon icon={Ellipsis} size={16} tone="secondary" />
          </View>
        </NativeDropdown>
      ) : null}
    </View>
  );
};

export interface ReplyHeaderProps extends ReplyActionsProps {
  author: Reply["author"];
  createdAt: number;
  editedAt: number | null;
  internal: boolean;
  isNew: boolean;
}

export const ReplyHeader = ({
  author,
  createdAt,
  editedAt,
  internal,
  isNew,
  ...actions
}: ReplyHeaderProps) => {
  const time = useTimestamp(createdAt);

  return (
    <View className="flex-row items-center gap-2 px-3">
      <AuthorAvatar author={author} size="sm" />
      <View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-x-1.5 gap-y-1">
        <Text numberOfLines={1} className="min-w-0 shrink font-medium text-[13px] leading-4">
          {authorName(author)}
        </Text>
        <AuthorChip author={author} />
        {internal ? <InternalReplyMarker /> : null}
        <Text
          numberOfLines={1}
          className="shrink-0 text-muted-foreground text-xs leading-4 tabular-nums"
        >
          {time}
        </Text>
        {editedAt ? (
          <Text className="shrink-0 text-muted-foreground text-xs leading-4">
            {m.sidebar_chrome_edited_label()}
          </Text>
        ) : null}
        {isNew ? (
          <View className="shrink-0 rounded-md bg-brand-500/10 px-1.5 py-0.5">
            <Text className="font-medium text-[11px] text-brand-600 leading-[13px] dark:text-brand-400">
              {m.common_labels_new_badge()}
            </Text>
          </View>
        ) : null}
      </View>
      <ReplyActions {...actions} />
    </View>
  );
};
