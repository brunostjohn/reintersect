import type { Favourites } from "@/components/home/homeMenuSections";
import type { NativeMenuItem } from "@/components/native/types";
import type { CirclesAllSignal } from "./types";
import type { CirclePins } from "./useCirclePins";
import type { CircleMenuStream } from "./useCircleStreams";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { menuSection } from "@/components/home/homeMenuSections";
import { runReportedMutation } from "./reportedMutation";
import { useCircleRowMenuSections } from "./useCircleRowMenuSections";

export interface CircleMenuItemsOptions {
  readonly signal: CirclesAllSignal;
  readonly favourites: Favourites;
  readonly pins: CirclePins;
  readonly chatEnabled: boolean;
  readonly streams: ReadonlyArray<CircleMenuStream>;
  readonly ambientUnread: boolean;
  readonly onCustomMute: () => void;
}

const pinItems = (pins: CirclePins, teamId: string): NativeMenuItem[] => {
  if (!pins.isPinned(teamId)) {
    return [
      {
        disabled: pins.full,
        icon: "pin",
        label: m.mobile_circles_pin(),
        onPress: () => pins.pin(teamId),
        subtitle: pins.full ? m.circles_actions_pins_full() : undefined,
      },
    ];
  }

  return [
    { icon: "pin-off", label: m.mobile_circles_unpin(), onPress: () => pins.unpin(teamId) },
    ...(pins.canMove(teamId, "up")
      ? [
          {
            icon: "arrow-up" as const,
            label: m.circles_actions_move_pin_up(),
            onPress: () => pins.move(teamId, "up"),
          },
        ]
      : []),
    ...(pins.canMove(teamId, "down")
      ? [
          {
            icon: "arrow-down" as const,
            label: m.circles_actions_move_pin_down(),
            onPress: () => pins.move(teamId, "down"),
          },
        ]
      : []),
  ];
};

export const useCircleMenuItems = ({
  signal,
  favourites,
  pins,
  chatEnabled,
  streams,
  ambientUnread,
  onCustomMute,
}: CircleMenuItemsOptions) => {
  const z = useZero();
  const { team, membership, teamId } = signal;
  const chatSurface = chatEnabled && team.kind === "chat";
  const sections = useCircleRowMenuSections({
    team,
    membership,
    favourites,
    chatEnabled,
    streams,
    onCustomMute,
    unread: signal.unreadCount > 0 || (chatSurface ? signal.hasNew : ambientUnread),
  });
  const peeking = team.visibility === "public" && !signal.joined;

  const join: NativeMenuItem = {
    icon: "log-in",
    label: m.circles_actions_join(),
    onPress: () =>
      runReportedMutation(
        () => z.mutate(mutators.circleMembership.join({ teamId })),
        m.circles_join_failed(),
      ),
  };
  const lead = favourites.ready ? 1 : 0;

  return [
    ...sections.slice(0, lead),
    ...menuSection([...pinItems(pins, teamId), ...(peeking ? [join] : [])]),
    ...sections.slice(lead),
  ];
};
