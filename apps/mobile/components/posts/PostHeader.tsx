import type { NativeContextMenuItem } from "@/components/native/NativeContextMenu";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { View } from "react-native";
import {
  AuthorAvatar,
  AuthorChip,
  authorName,
  authorSubtitle,
} from "@/components/posts/AuthorIdentity";
import { usePost } from "@/components/posts/postContext";
import { postPublicLinkSource } from "@/components/posts/postPublicLinkSource";
import { PublicLinkChip } from "@/components/publicLinks/PublicLinkChip";
import { useTimestamp } from "@/hooks/useTimestamp";
import { loadOptionalModule } from "@/lib/optionalNativeModule";

type ClipboardModule = typeof import("expo-clipboard");

export const Clipboard = loadOptionalModule(
  "ExpoClipboard",
  () => require("expo-clipboard") as ClipboardModule,
);

export interface BuildPostMenuItemsOptions {
  canEdit: boolean;
  canCopyLink: boolean;
  canDelete: boolean;
  canInvite: boolean;
  canToggleRead: boolean;
  canToggleSubscription: boolean;
  isSubscribed: boolean;
  isUnread: boolean;
  sharePublicly: NativeContextMenuItem | null;
  onEdit: () => void;
  onCopyLink: () => void;
  onShare: () => void;
  onInvite: () => void;
  onToggleSubscription: () => void;
  onToggleRead: () => void;
  onDelete: () => void;
}

type MenuEntry = readonly [boolean, NativeContextMenuItem];

const enabledItems = (entries: readonly MenuEntry[]) =>
  entries.flatMap(([enabled, item]) => (enabled ? [item] : []));

export const groupMenuItems = (groups: readonly (readonly NativeContextMenuItem[])[]) =>
  groups.flatMap((items): NativeContextMenuItem[] =>
    items.length === 0 ? [] : [{ inline: true, label: "", submenu: items }],
  );

export const buildPostMenuItems = (options: BuildPostMenuItemsOptions) => {
  const edit = enabledItems([
    [options.canEdit, { icon: "pencil", label: m.common_actions_edit(), onPress: options.onEdit }],
  ]);
  const share = [
    ...enabledItems([
      [
        options.canCopyLink && Clipboard !== null,
        { icon: "link", label: m.common_actions_copy_link(), onPress: options.onCopyLink },
      ],
      [
        options.canCopyLink,
        { icon: "share", label: m.common_actions_share_conversation(), onPress: options.onShare },
      ],
    ]),
    ...Array.fromNullable(options.sharePublicly),
    ...enabledItems([
      [
        options.canInvite,
        { icon: "user-plus", label: m.common_labels_invite_people(), onPress: options.onInvite },
      ],
    ]),
  ];
  const state = enabledItems([
    [
      options.canToggleRead,
      {
        icon: options.isUnread ? "check" : "circle-dot",
        label: options.isUnread
          ? m.common_actions_mark_as_read()
          : m.common_actions_mark_as_unread(),
        onPress: options.onToggleRead,
      },
    ],
    [
      options.canToggleSubscription,
      {
        icon: options.isSubscribed ? "bell-off" : "bell",
        label: options.isSubscribed
          ? m.mobile_posts_menu_turn_off_notifications()
          : m.circles_post_notifications_follow(),
        onPress: options.onToggleSubscription,
      },
    ],
  ]);
  const destructive = enabledItems([
    [
      options.canDelete,
      {
        destructive: true,
        icon: "trash",
        label: m.common_actions_delete_conversation(),
        onPress: options.onDelete,
      },
    ],
  ]);

  return {
    destructive,
    edit,
    items: groupMenuItems([edit, share, state, destructive]),
    share,
    state,
  };
};

export const PostHeader = () => {
  const { post } = usePost();
  const time = useTimestamp(post.createdAt);
  const subtitle = authorSubtitle(post.author);

  return (
    <View testID="postAuthor" className="flex-row items-center gap-2 px-4">
      <View className="min-w-0 shrink flex-row items-center gap-2">
        <AuthorAvatar author={post.author} size="md" />
        <View className="min-w-0 shrink gap-1">
          <View className="flex-row items-center gap-1.5">
            <Text
              numberOfLines={1}
              className="shrink font-medium text-sm leading-4 tracking-[-0.7px]"
            >
              {authorName(post.author)}
            </Text>
            <AuthorChip author={post.author} />
          </View>
          {subtitle ? (
            <Text
              numberOfLines={1}
              className="text-muted-foreground text-xs leading-[14px] tracking-[-0.6px]"
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      <View className="ml-auto shrink-0 flex-row items-center gap-2">
        <PublicLinkChip source={postPublicLinkSource(post)} entry="post_chip" />
        <Text numberOfLines={1} className="text-muted-foreground text-xs tabular-nums">
          {time}
        </Text>
        {post.editedAt ? (
          <Text className="text-muted-foreground text-xs">{m.sidebar_chrome_edited_label()}</Text>
        ) : null}
      </View>
    </View>
  );
};
