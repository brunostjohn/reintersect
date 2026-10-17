import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import type { CircleConnectionMark } from "@/components/connect/circleConnectionMark";
import type { HomeCircleMembership, HomeTeam } from "@/components/home/types";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { teamHead, teamMemberReadState } from "@reintersect/zero/helpers";
import { useRouter } from "expo-router";
import { BellOff, Lock, Pin } from "lucide-react-native";
import { memo } from "react";
import { Pressable, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { useCircleOpenIntent } from "@/components/circleChat/useCircleChatIntent";
import { RowGlyph } from "@/components/circlesAll/AllListRowParts";
import { isMutedAt } from "@/components/circlesAll/circleSignals";
import { CircleListMark } from "@/components/connect/CircleListMark";
import { CircleRowLeading } from "@/components/connect/CircleRowLeading";
import { useCircleRowConnection } from "@/components/connect/useCircleRowConnection";
import { HomeNavRow } from "@/components/home/HomeNavRow";
import { HomeUnreadCount } from "@/components/home/HomeUnreadCount";
import { RowUpgradeScope } from "@/components/lists/rowUpgrades";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { PRESENCE_FAST_MS, presenceFadeIn } from "@/components/native/presenceMotion";
import { useChangedSinceMount } from "@/hooks/useChangedSinceMount";
import { useCircleAmbientState } from "@/hooks/useCircleAmbientActivity";
import { useCircleChatEnabled } from "@/hooks/useCircleChatFlag";
import { haptics } from "@/lib/haptics";

interface CircleMarksProps {
  team: HomeTeam;
  mark: CircleConnectionMark | undefined;
  pinned: boolean;
}

const CircleMarks = ({ team, mark, pinned }: CircleMarksProps) => (
  <View className="shrink-0 flex-row items-center gap-1.5">
    {mark ? <CircleListMark mark={mark} /> : null}
    {team.visibility === "private" ? (
      <RowGlyph icon={Lock} label={m.common_labels_private_circle()} />
    ) : null}
    {pinned ? <RowGlyph icon={Pin} label={m.circles_all_pinned()} /> : null}
  </View>
);

interface JoinButtonProps {
  name: string;
  onJoin: () => void;
}

const JoinButton = ({ name, onJoin }: JoinButtonProps) => (
  <Pressable
    testID="circleJoinButton"
    accessibilityRole="button"
    accessibilityLabel={m.circles_sidebar_join_circle({ name })}
    onPress={guardMenuPress(() => {
      haptics.press();
      onJoin();
    })}
    className="min-h-11 justify-center px-4 active:opacity-60"
  >
    <Text className="font-medium text-muted-foreground text-subhead">
      {m.circles_sidebar_join()}
    </Text>
  </Pressable>
);

interface AmbientDotProps {
  reserved: boolean;
  shown: boolean;
}

const AmbientDot = ({ reserved, shown }: AmbientDotProps) => {
  const reduceMotion = useReducedMotion();
  const arrived = useChangedSinceMount(shown);
  const dot = shown ? (
    <Animated.View
      entering={arrived ? presenceFadeIn(reduceMotion, PRESENCE_FAST_MS) : undefined}
      className="size-2 rounded-full bg-brand-500"
    />
  ) : null;

  return reserved ? <View className="min-w-5 items-end">{dot}</View> : dot;
};

interface CircleBadgeProps {
  muted: boolean;
  notifyCount: number;
  ambient: boolean;
  ambientPossible: boolean;
}

const CircleBadge = ({ muted, notifyCount, ambient, ambientPossible }: CircleBadgeProps) => {
  if (muted) {
    return (
      <View accessible accessibilityLabel={m.common_status_notifications_muted()}>
        <Icon icon={BellOff} size={14} tone="secondary" />
      </View>
    );
  }
  if (notifyCount > 0) return <HomeUnreadCount count={notifyCount} />;

  return <AmbientDot reserved={ambientPossible} shown={ambient} />;
};

const hasUnreadChat = (latest: string | null | undefined, read: string | null | undefined) =>
  latest != null && read != null && latest > read;

export interface HomeCircleRowViewProps {
  team: HomeTeam;
  membership: HomeCircleMembership;
  unreadCount: number;
  menuItems: ReadonlyArray<NativeMenuItem>;
  testID: string;
  pinned?: boolean;
  connectPeer?: OwnConnectPeer;
  onJoin?: () => void;
}

const CircleRowView = ({
  team,
  membership,
  unreadCount,
  menuItems,
  testID,
  pinned = false,
  connectPeer,
  onJoin,
}: HomeCircleRowViewProps) => {
  const router = useRouter();
  const chatOn = useCircleChatEnabled();
  const preloadOpen = useCircleOpenIntent(chatOn);
  const chatSurface = chatOn && team.kind === "chat";
  const { counterpart, mark } = useCircleRowConnection({ connectPeer, team });
  const read = teamMemberReadState(membership);
  const postsActivity = useCircleAmbientState({
    lastSeenActivityId: read.lastSeenActivityId,
    team: chatSurface ? { id: team.id, messageBoardActivity: undefined } : team,
  });
  const title = counterpart?.displayName ?? team.name;
  const muted = isMutedAt(membership, Date.now());
  const notifyCount = muted || onJoin !== undefined ? 0 : unreadCount;
  const activity = chatSurface
    ? hasUnreadChat(teamHead(team).latestStreamEntryId, read.chatReadEntryId)
    : postsActivity.unread;
  const ambient = !muted && activity;

  return (
    <RowUpgradeScope>
      <NativeContextMenu items={menuItems} title={team.name}>
        <HomeNavRow
          testID={testID}
          title={title}
          subtitle={counterpart && title !== team.name ? team.name : undefined}
          muted={muted}
          emphasized={notifyCount > 0}
          accessibilityLabel={ambient ? `${title}, ${m.notifications_filter_unread()}` : title}
          leading={<CircleRowLeading emoji={team.emoji} counterpart={counterpart} />}
          titleAccessory={<CircleMarks team={team} mark={mark} pinned={pinned} />}
          trailing={
            onJoin === undefined ? (
              <CircleBadge
                muted={muted}
                notifyCount={notifyCount}
                ambient={ambient}
                ambientPossible={!chatSurface && postsActivity.possible}
              />
            ) : undefined
          }
          action={
            onJoin === undefined ? undefined : <JoinButton name={team.name} onJoin={onJoin} />
          }
          onPress={() => router.push(`/circle/${team.slug}`)}
          onPressIn={() => preloadOpen({ teamId: team.id, team, membership })}
        />
      </NativeContextMenu>
    </RowUpgradeScope>
  );
};

export const HomeCircleRowView = memo(CircleRowView);
