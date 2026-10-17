import type { CirclePins } from "@/components/circlesAll/useCirclePins";
import type { CircleMenuStream } from "@/components/circlesAll/useCircleStreams";
import type { FavouritePlacement, Favourites } from "@/components/home/homeMenuSections";
import type { HomeCircleMembership, HomeTeam } from "@/components/home/types";
import { teamMemberReadState } from "@reintersect/zero/helpers";
import { useCircleRowMenuSections } from "@/components/circlesAll/useCircleRowMenuSections";
import { circlePinItem, withPinSection } from "@/components/home/favouritePinItems";
import { HomeCircleRowView } from "@/components/home/HomeCircleRowView";
import { useCircleAmbientActivity } from "@/hooks/useCircleAmbientActivity";
import { useCircleChatEnabled } from "@/hooks/useCircleChatFlag";

export interface HomeCircleRowProps {
  team: HomeTeam;
  membership: HomeCircleMembership;
  unreadCount: number;
  favourites: Favourites;
  placement: FavouritePlacement;
  pins: CirclePins;
  streams: ReadonlyArray<CircleMenuStream>;
  onCustomMute: (teamSlug: string) => void;
}

export const HomeCircleRow = ({
  team,
  membership,
  unreadCount,
  favourites,
  placement,
  pins,
  streams,
  onCustomMute,
}: HomeCircleRowProps) => {
  const chatEnabled = useCircleChatEnabled();
  const activityUnread = useCircleAmbientActivity({
    lastSeenActivityId: teamMemberReadState(membership).lastSeenActivityId,
    team:
      chatEnabled && team.kind === "chat" ? { id: team.id, messageBoardActivity: undefined } : team,
  });
  const sections = useCircleRowMenuSections({
    favourites,
    membership,
    placement,
    team,
    chatEnabled,
    streams,
    unread: unreadCount > 0 || activityUnread,
    onCustomMute: () => onCustomMute(team.slug),
  });

  return (
    <HomeCircleRowView
      testID={`favouriteRow-${team.slug}`}
      team={team}
      membership={membership}
      unreadCount={unreadCount}
      menuItems={withPinSection({
        sections,
        favouritesReady: favourites.ready,
        item: circlePinItem(pins, team.id),
      })}
    />
  );
};
