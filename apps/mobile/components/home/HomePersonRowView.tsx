import type { AvatarUser } from "@/components/AvatarWrapper";
import type { HomePersonConversation } from "@/components/home/types";
import type { NativeMenuItem } from "@/components/native/types";
import type { MessageSnippet } from "@/components/peopleAll/peopleAllRows";
import type { PersonMessageInput } from "@/components/peopleAll/personSignals";
import type { StatusCustomEmojiLookup } from "@/components/peopleAll/useStatusCustomEmoji";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { useRouter } from "expo-router";
import { BellOff, Pin } from "lucide-react-native";
import { memo } from "react";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { useDmChatIntent } from "@/components/circleChat/useCircleChatIntent";
import { RowGlyph } from "@/components/circlesAll/AllListRowParts";
import { HomeNavRow } from "@/components/home/HomeNavRow";
import { HomeUnreadCount } from "@/components/home/HomeUnreadCount";
import { personConversationState } from "@/components/home/usePersonRowMenu";
import { RowUpgradeScope } from "@/components/lists/rowUpgrades";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { PersonStatusEmoji } from "@/components/peopleAll/PersonStatusEmoji";
import { messageSnippet } from "@/components/peopleAll/peopleAllRows";
import { Timestamp } from "@/components/Timestamp";

const AVATAR_SIZE = 28;

type ConversationState = Pick<
  HomePersonConversation,
  "unreadCount" | "markedUnreadAt" | "notificationsMutedAt" | "notificationsMutedUntil"
>;

const previewText = (snippet: MessageSnippet) => {
  if (snippet.kind === "call") return m.people_all_line_call();
  if (snippet.kind === "attachment") return m.people_all_line_attachment();

  return snippet.text;
};

const unreadPreview = (lastMessage: PersonMessageInput | null | undefined) =>
  Option.getOrUndefined(
    Option.map(
      Option.flatMap(Option.fromNullable(lastMessage), (message) =>
        messageSnippet({ message, mine: false }),
      ),
      previewText,
    ),
  );

interface PersonTrailingProps {
  muted: boolean;
  markedUnread: boolean;
  unreadCount: number;
  lastMessage: PersonMessageInput | null | undefined;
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
          <View accessible accessibilityLabel={m.common_status_notifications_muted()}>
            <Icon icon={BellOff} size={14} tone="secondary" />
          </View>
        ) : null}
        {unreadCount > 0 ? <HomeUnreadCount count={unreadCount} /> : null}
        {unreadCount === 0 && markedUnread ? (
          <View
            accessible
            accessibilityLabel={m.sidebar_people_marked_unread()}
            className="size-2 rounded-full bg-brand-500"
          />
        ) : null}
      </View>
    </View>
  );
};

export interface HomePersonRowViewProps {
  personId: string;
  name: string;
  conversation: ConversationState | undefined;
  menuItems: ReadonlyArray<NativeMenuItem>;
  user?: AvatarUser | null;
  customEmojiById: StatusCustomEmojiLookup;
  lastMessage?: PersonMessageInput | null;
  pinned?: boolean;
  testID?: string;
}

const PersonRowView = ({
  personId,
  name,
  conversation,
  menuItems,
  user,
  customEmojiById,
  lastMessage,
  pinned = false,
  testID,
}: HomePersonRowViewProps) => {
  const router = useRouter();
  const preloadDm = useDmChatIntent();
  const { muted } = personConversationState(conversation);
  const unreadCount = conversation?.unreadCount ?? 0;
  const markedUnread = conversation?.markedUnreadAt != null;

  return (
    <RowUpgradeScope>
      <NativeContextMenu items={menuItems} title={name}>
        <HomeNavRow
          testID={testID}
          title={name}
          subtitle={unreadCount > 0 ? unreadPreview(lastMessage) : undefined}
          muted={muted}
          emphasized={unreadCount > 0 || markedUnread}
          leading={
            <AvatarWrapper
              memberId={personId}
              user={user}
              presence
              size={AVATAR_SIZE}
              className="size-7"
            />
          }
          titleAccessory={
            <View className="shrink-0 flex-row items-center gap-1.5">
              <PersonStatusEmoji personId={personId} customEmojiById={customEmojiById} />
              {pinned ? <RowGlyph icon={Pin} label={m.people_pinned()} /> : null}
            </View>
          }
          trailing={
            <PersonTrailing
              muted={muted}
              markedUnread={markedUnread}
              unreadCount={unreadCount}
              lastMessage={lastMessage}
            />
          }
          onPress={() => router.push(`/person/${personId}`)}
          onPressIn={() => preloadDm(personId)}
        />
      </NativeContextMenu>
    </RowUpgradeScope>
  );
};

export const HomePersonRowView = memo(PersonRowView);
