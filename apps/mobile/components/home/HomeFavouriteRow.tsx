import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { CirclePins } from "@/components/circlesAll/useCirclePins";
import type { FavouritePlacement, Favourites } from "@/components/home/homeMenuSections";
import type { PersonPins } from "@/components/peopleAll/usePersonPins";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { BellOff } from "lucide-react-native";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { conversationHasUnread } from "@/components/agents/agentConversationMeta";
import { Blobatar } from "@/components/Blobatar";
import { FavouriteReorderList } from "@/components/home/FavouriteReorderList";
import { HomeCircleRow } from "@/components/home/HomeCircleRow";
import { useHomeFavouriteRows } from "@/components/home/HomeListProvider";
import { HomePersonRow } from "@/components/home/HomePersonRow";
import { useAgentFavouriteMenu } from "@/components/home/useAgentFavouriteMenu";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { useMyMemberId } from "@/lib/member";
import { memberDisplayName } from "@/lib/people";
import { agentSeeds } from "@/lib/routeSeeds";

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
        onPress={() => {
          agentSeeds.remember(conversation.id, {
            title: conversation.title,
            conversationType: conversation.conversationType,
          });
          router.push({ pathname: "/agent/[id]", params: { id: conversation.id } });
        }}
      />
    </NativeContextMenu>
  );
};

export interface FavouritePins {
  readonly circles: CirclePins;
  readonly people: PersonPins;
  readonly onCustomMute: (teamSlug: string) => void;
}

export interface HomeFavouriteRowProps {
  favourite: Favourite;
  index: number;
  count: number;
}

export const HomeFavouriteRow = ({ favourite, index, count }: HomeFavouriteRowProps) => {
  const { favourites, circleCounts, circleStreams, customEmojiById, pins } = useHomeFavouriteRows();
  const { team, person, memberAgentConversation } = favourite;
  const placement = { count, id: favourite.id, index };

  if (team?.teamMembers) {
    return (
      <HomeCircleRow
        team={team}
        membership={team.teamMembers}
        unreadCount={circleCounts[team.id] ?? 0}
        favourites={favourites}
        placement={placement}
        pins={pins.circles}
        streams={circleStreams(team.id)}
        onCustomMute={pins.onCustomMute}
      />
    );
  }
  if (person?.user) {
    return (
      <HomePersonRow
        personId={person.id}
        name={memberDisplayName(person.user)}
        user={person.user}
        customEmojiById={customEmojiById}
        conversation={person.fromConversations}
        favourites={favourites}
        placement={placement}
        pins={pins.people}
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

export const HomeFavouriteReorder = () => {
  const { reorderRows, onReorder, onStep } = useHomeFavouriteRows();

  return <FavouriteReorderList rows={reorderRows} onMove={onReorder} onStep={onStep} />;
};
