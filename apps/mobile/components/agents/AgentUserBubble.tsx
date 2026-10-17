import type { ReactNode } from "react";
import type { NativeContextMenuItem } from "@/components/native/NativeContextMenu";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { copyAgentText } from "@/components/agents/AgentMessageActions";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";

export interface AgentMessageAuthor {
  memberId: string;
  name: string;
}

export interface AgentUserBubbleProps {
  testID: string;
  copyText: string;
  attachments?: ReactNode;
  wide?: boolean;
  author?: AgentMessageAuthor;
  onAddReaction?: () => void;
  onEdit?: () => void;
  children: ReactNode;
}

export const AgentUserBubble = ({
  testID,
  copyText,
  attachments,
  wide = false,
  author,
  onAddReaction,
  onEdit,
  children,
}: AgentUserBubbleProps) => {
  const theme = useTheme();
  const copyItem: NativeContextMenuItem = {
    label: m.common_actions_copy(),
    onPress: () =>
      void copyAgentText(copyText).then((written) => {
        if (written) haptics.success();
      }),
    icon: "copy",
  };
  const editItem: NativeContextMenuItem = {
    label: m.common_actions_edit(),
    onPress: () => onEdit?.(),
    icon: "pencil",
  };
  const reactItem: NativeContextMenuItem = {
    label: m.common_actions_add_reaction(),
    onPress: () => onAddReaction?.(),
    icon: "smile-plus",
  };
  const items = [
    ...(copyText ? [copyItem] : []),
    ...(onAddReaction ? [reactItem] : []),
    ...(onEdit ? [editItem] : []),
  ];

  const bubble = (
    <View className={wide ? "w-[85%]" : "max-w-[85%]"}>
      <NativeContextMenu items={items} previewRadius={20} previewColor={theme.muted}>
        <View className="rounded-[20px] bg-muted px-4 py-2.5" style={{ borderCurve: "continuous" }}>
          {children}
        </View>
      </NativeContextMenu>
    </View>
  );

  if (!author)
    return (
      <View testID={testID} className="items-end gap-1.5 pl-10">
        {bubble}
        {attachments}
      </View>
    );
  return (
    <View testID={testID} className="items-end gap-1.5 pl-10">
      {author.name ? (
        <Text numberOfLines={1} className="mr-8 text-caption2 text-muted-foreground">
          {author.name}
        </Text>
      ) : null}
      <View className="w-full flex-row items-start justify-end gap-2">
        {bubble}
        <AvatarWrapper memberId={author.memberId} className="mt-1.5 size-6" />
      </View>
      <View className="mr-8 items-end">{attachments}</View>
    </View>
  );
};
