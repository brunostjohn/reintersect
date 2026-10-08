import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { FavouritePlacement, Favourites } from "@/components/home/homeMenuSections";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { BellOff } from "lucide-react-native";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { conversationHasUnread } from "@/components/agents/agentConversationMeta";
import { Blobatar } from "@/components/Blobatar";
import { HomeCircleRow } from "@/components/home/HomeCircleRow";
import { HomePersonRow } from "@/components/home/HomePersonRow";
import { useAgentFavouriteMenu } from "@/components/home/useAgentFavouriteMenu";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { useMyMemberId } from "@/lib/member";
import { memberDisplayName } from "@/lib/people";

export type Favourite = QueryResultType<typeof queries.favourites.mine>[number];

type AgentConversation = NonNullable<Favourite["memberAgentConversation"]>;

export const favouriteTitle = (favourite: Favourite) =>
  favourite.team?.name ??
  (favourite.person?.user ? memberDisplayName(favourite.person.user) : null) ??
  favourite.memberAgentConversation?.title ??
  m.common_labels_new_chat();

export const isRenderableFavourite = (favourite: Favourite) =>
  Boolean(
    favourite.team?.teamMembers || favourite.person?.user || favourite.memberAgentConversation,
  );

export const FavouriteLeading = ({ favourite }: { favourite: Favourite }) => {
  if (favourite.team) return <Text className="text-[21px]">{favourite.team.emoji}</Text>;
  if (favourite.person) return <AvatarWrapper memberId={favourite.person.id} className="size-7" />;
  if (favourite.memberAgentConversation) {
    return <Blobatar id={favourite.memberAgentConversation.id} size={28} />;
  }
  return null;
};

interface AgentFavouriteRowProps {
  conversation: AgentConversation;
  favourites: Favourites;
  placement: FavouritePlacement;
}

const AgentFavouriteRow = ({ conversation, favourites, placement }: AgentFavouriteRowProps) => {
  const router = useRouter();
  const myMemberId = useMyMemberId();
  const unread = conversationHasUnread(conversation, false);
  const muted = Boolean(conversation.mutes);
  const title = conversation.title ?? m.common_labels_new_chat();
  const menuItems = useAgentFavouriteMenu({
    conversation,
    favourites,
    isOwner: conversation.memberId === myMemberId,
    placement,
  });

  return (
    <NativeContextMenu items={menuItems} title={title}>
      <ListRow
        testID={`favouriteRow-${conversation.id}`}
        title={title}
        tone={muted ? "secondary" : "label"}
        emphasized={unread && !muted}
        leading={<Blobatar id={conversation.id} size={28} />}
        trailing={
          muted || unread ? (
            <View className="flex-row items-center gap-1.5">
              {muted ? <Icon icon={BellOff} size={14} tone="tertiary" /> : null}
              {unread && !muted ? <View className="size-2 rounded-full bg-brand-500" /> : null}
            </View>
          ) : undefined
        }
        onPress={() => router.push({ pathname: "/agent/[id]", params: { id: conversation.id } })}
      />
    </NativeContextMenu>
  );
};

export interface HomeFavouriteRowProps {
  favourite: Favourite;
  favourites: Favourites;
  placement: FavouritePlacement;
  circleCounts: Record<string, number>;
}

export const HomeFavouriteRow = ({
  favourite,
  favourites,
  placement,
  circleCounts,
}: HomeFavouriteRowProps) => {
  const { team, person, memberAgentConversation } = favourite;

  if (team?.teamMembers) {
    return (
      <HomeCircleRow
        team={team}
        membership={team.teamMembers}
        unreadCount={circleCounts[team.id] ?? 0}
        favourites={favourites}
        placement={placement}
      />
    );
  }
  if (person?.user) {
    return (
      <HomePersonRow
        personId={person.id}
        name={memberDisplayName(person.user)}
        conversation={person.fromConversations}
        favourites={favourites}
        placement={placement}
      />
    );
  }
  if (memberAgentConversation) {
    return (
      <AgentFavouriteRow
        conversation={memberAgentConversation}
        favourites={favourites}
        placement={placement}
      />
    );
  }
  return null;
};
