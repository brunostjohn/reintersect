import type { JSONContent } from "@tiptap/core";
import type { FavouritePlacement, Favourites } from "@/components/home/homeMenuSections";
import type { HomePersonConversation } from "@/components/home/types";
import { m } from "@reintersect/copy/messages";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { useRouter } from "expo-router";
import { BellOff } from "lucide-react-native";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { HomeUnreadCount } from "@/components/home/HomeUnreadCount";
import { personConversationState, usePersonRowMenu } from "@/components/home/usePersonRowMenu";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { Timestamp } from "@/components/Timestamp";

interface LastMessage {
  content: unknown;
  createdAt: number;
}

export interface HomePersonRowProps {
  personId: string;
  name: string;
  conversation: HomePersonConversation | undefined;
  lastMessage?: LastMessage;
  favourites: Favourites;
  placement?: FavouritePlacement;
}

interface PersonTrailingProps {
  muted: boolean;
  markedUnread: boolean;
  unreadCount: number;
  lastMessage: LastMessage | undefined;
}

const PersonTrailing = ({ muted, markedUnread, unreadCount, lastMessage }: PersonTrailingProps) => {
  if (unreadCount === 0 && !muted && !markedUnread) return null;
  return (
    <View className="items-end gap-1">
      {unreadCount > 0 && lastMessage ? (
        <Timestamp timestamp={lastMessage.createdAt} size="sm" variant="compact" />
      ) : null}
      <View className="flex-row items-center gap-1.5">
        {muted ? (
          <View accessibilityLabel={m.common_status_notifications_muted()}>
            <Icon icon={BellOff} size={14} tone="tertiary" />
          </View>
        ) : null}
        {unreadCount > 0 ? <HomeUnreadCount count={unreadCount} /> : null}
        {unreadCount === 0 && markedUnread ? (
          <View
            accessibilityLabel={m.sidebar_people_marked_unread()}
            className="size-2 rounded-full bg-brand-500"
          />
        ) : null}
      </View>
    </View>
  );
};

export const HomePersonRow = ({
  personId,
  name,
  conversation,
  lastMessage,
  favourites,
  placement,
}: HomePersonRowProps) => {
  const router = useRouter();
  const { muted } = personConversationState(conversation);
  const unreadCount = conversation?.unreadCount ?? 0;
  const markedUnread = conversation?.markedUnreadAt != null;
  const preview =
    unreadCount > 0 && lastMessage ? plainTextFromContent(lastMessage.content as JSONContent) : "";
  const menuItems = usePersonRowMenu({ conversation, favourites, personId, placement });

  return (
    <NativeContextMenu items={menuItems} title={name}>
      <ListRow
        testID={placement ? `favouriteRow-${personId}` : undefined}
        title={name}
        subtitle={preview === "" ? undefined : preview}
        tone={muted ? "secondary" : "label"}
        emphasized={unreadCount > 0 || markedUnread}
        leading={<AvatarWrapper memberId={personId} className="size-7" />}
        trailing={
          <PersonTrailing
            muted={muted}
            markedUnread={markedUnread}
            unreadCount={unreadCount}
            lastMessage={lastMessage}
          />
        }
        onPress={() => router.push(`/person/${personId}`)}
      />
    </NativeContextMenu>
  );
};
