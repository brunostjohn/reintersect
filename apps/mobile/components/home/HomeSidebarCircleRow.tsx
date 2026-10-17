import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import type { CirclesAllSignal } from "@/components/circlesAll/types";
import type { CirclePins } from "@/components/circlesAll/useCirclePins";
import type { CircleStreamsLookup } from "@/components/circlesAll/useCircleStreams";
import type { Favourites } from "@/components/home/homeMenuSections";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { runReportedMutation } from "@/components/circlesAll/reportedMutation";
import { useCircleListRowMenu } from "@/components/circlesAll/useCircleListRowMenu";
import { HomeCircleRowView } from "@/components/home/HomeCircleRowView";
import { useHomeCircleRows } from "@/components/home/HomeListProvider";
import { reorderPinsItem, withPinItems } from "@/components/home/homePinMenu";

export interface SidebarCircleContext {
  readonly favourites: Favourites;
  readonly pins: CirclePins;
  readonly chatEnabled: boolean;
  readonly streamsOf: CircleStreamsLookup;
  readonly pinnedCount: number;
  readonly connectPeerOf: (teamId: string) => OwnConnectPeer | undefined;
  readonly onCustomMute: (teamSlug: string) => void;
  readonly onReorderPins: () => void;
}

export interface HomeSidebarCircleRowProps {
  signal: CirclesAllSignal;
}

export const HomeSidebarCircleRow = ({ signal }: HomeSidebarCircleRowProps) => {
  const context = useHomeCircleRows();
  const { team, membership } = signal;
  const pinned = signal.pinPosition !== null;
  const sections = useCircleListRowMenu({
    chatEnabled: context.chatEnabled,
    favourites: context.favourites,
    pins: context.pins,
    signal,
    streams: context.streamsOf(team.id),
    onCustomMute: () => context.onCustomMute(team.slug),
  });
  const menuItems = withPinItems({
    sections,
    favouritesReady: context.favourites.ready,
    items: pinned && context.pinnedCount > 1 ? [reorderPinsItem(context.onReorderPins)] : [],
  });

  return (
    <HomeCircleRowView
      testID={`circleRow-${team.slug}`}
      team={team}
      membership={membership}
      unreadCount={signal.unreadCount}
      menuItems={menuItems}
      pinned={pinned}
      connectPeer={team.external ? context.connectPeerOf(team.id) : undefined}
    />
  );
};

const NO_MENU: ReadonlyArray<NativeMenuItem> = [];

export const HomePeekCircleRow = ({ signal }: { signal: CirclesAllSignal }) => {
  const z = useZero();
  const { team, membership, teamId } = signal;

  const join = () =>
    runReportedMutation(
      () => z.mutate(mutators.circleMembership.join({ teamId })),
      m.circles_join_failed(),
    );

  return (
    <HomeCircleRowView
      testID={`circleRow-${team.slug}`}
      team={team}
      membership={membership}
      unreadCount={0}
      menuItems={NO_MENU}
      onJoin={join}
    />
  );
};
