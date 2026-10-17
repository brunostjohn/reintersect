import type { Favourites } from "@/components/home/homeMenuSections";
import type { CirclesAllSignal } from "./types";
import type { CirclePins } from "./useCirclePins";
import type { CircleMenuStream } from "./useCircleStreams";
import { teamMemberReadState } from "@reintersect/zero/helpers";
import { useCircleAmbientActivity } from "@/hooks/useCircleAmbientActivity";
import { useCircleMenuItems } from "./useCircleMenuItems";

interface CircleListRowMenuOptions {
  readonly signal: CirclesAllSignal;
  readonly favourites: Favourites;
  readonly pins: CirclePins;
  readonly chatEnabled: boolean;
  readonly streams: ReadonlyArray<CircleMenuStream>;
  readonly onCustomMute: () => void;
}

export const useCircleListRowMenu = ({
  signal,
  favourites,
  pins,
  chatEnabled,
  streams,
  onCustomMute,
}: CircleListRowMenuOptions) => {
  const { team, membership } = signal;
  const ambientUnread = useCircleAmbientActivity({
    lastSeenActivityId: teamMemberReadState(membership).lastSeenActivityId,
    team:
      chatEnabled && team.kind === "chat" ? { id: team.id, messageBoardActivity: undefined } : team,
  });

  return useCircleMenuItems({
    signal,
    favourites,
    pins,
    chatEnabled,
    streams,
    ambientUnread,
    onCustomMute,
  });
};
