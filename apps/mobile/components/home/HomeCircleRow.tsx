import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import type { CircleConnectionMark } from "@/components/connect/circleConnectionMark";
import type { FavouritePlacement, Favourites } from "@/components/home/homeMenuSections";
import type { HomeCircleMembership, HomeTeam } from "@/components/home/types";
import { m } from "@reintersect/copy/messages";
import { useRouter } from "expo-router";
import { Lock } from "lucide-react-native";
import { View } from "react-native";
import { CircleListMark } from "@/components/connect/CircleListMark";
import { CircleRowLeading } from "@/components/connect/CircleRowLeading";
import { useCircleRowConnection } from "@/components/connect/useCircleRowConnection";
import { HomeUnreadCount } from "@/components/home/HomeUnreadCount";
import { useCircleRowMenu } from "@/components/home/useCircleRowMenu";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { useCircleAmbientActivity } from "@/hooks/useCircleAmbientActivity";

export interface HomeCircleRowProps {
  team: HomeTeam;
  membership: HomeCircleMembership;
  unreadCount: number;
  favourites: Favourites;
  placement?: FavouritePlacement;
  connectPeer?: OwnConnectPeer;
}

const isMuted = ({ notificationsMutedAt, notificationsMutedUntil }: HomeCircleMembership) =>
  notificationsMutedAt !== null &&
  (notificationsMutedUntil === null || notificationsMutedUntil > Date.now());

interface CircleTrailingProps {
  team: HomeTeam;
  mark: CircleConnectionMark | undefined;
  notifyCount: number;
  activityUnread: boolean;
}

const CircleTrailing = ({ team, mark, notifyCount, activityUnread }: CircleTrailingProps) => (
  <View className="flex-row items-center gap-2">
    {mark ? <CircleListMark mark={mark} /> : null}
    {team.visibility === "private" ? <Icon icon={Lock} size={12} tone="tertiary" /> : null}
    {notifyCount > 0 ? <HomeUnreadCount count={notifyCount} /> : null}
    {activityUnread && notifyCount === 0 ? (
      <View className="size-2 rounded-full bg-brand-500" />
    ) : null}
  </View>
);

export const HomeCircleRow = ({
  team,
  membership,
  unreadCount,
  favourites,
  placement,
  connectPeer,
}: HomeCircleRowProps) => {
  const router = useRouter();
  const { counterpart, mark } = useCircleRowConnection({ connectPeer, team });
  const title = counterpart?.displayName ?? team.name;
  const muted = isMuted(membership);
  const activityUnread = useCircleAmbientActivity({
    lastSeenActivityId: membership.lastSeenActivityId,
    team,
  });
  const notifyCount = muted ? 0 : unreadCount;
  const ambient = !muted && activityUnread;
  const menuItems = useCircleRowMenu({
    favourites,
    membership,
    placement,
    team,
    unread: unreadCount > 0 || activityUnread,
  });

  return (
    <NativeContextMenu items={menuItems} title={team.name}>
      <ListRow
        testID={placement ? `favouriteRow-${team.slug}` : `circleRow-${team.slug}`}
        title={title}
        subtitle={counterpart && title !== team.name ? team.name : undefined}
        tone={muted ? "secondary" : "label"}
        emphasized={notifyCount > 0}
        accessibilityLabel={ambient ? `${title}, ${m.notifications_filter_unread()}` : title}
        leading={<CircleRowLeading emoji={team.emoji} counterpart={counterpart} />}
        trailing={
          <CircleTrailing
            team={team}
            mark={mark}
            notifyCount={notifyCount}
            activityUnread={ambient}
          />
        }
        onPress={() => router.push(`/circle/${team.slug}`)}
      />
    </NativeContextMenu>
  );
};
