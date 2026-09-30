import type { CallLiveState } from "$lib/components/calls/types";
import { stillOpenCount } from "$lib/components/calls/panel/context/agendaModel";
import { catchUpFor } from "$lib/components/calls/room/catchUp";

export type DoorwayLiveSource = (callId: string) => Promise<CallLiveState>;

export const doorwayCatchUp = (live: CallLiveState, selfMemberId: string) => {
  const catchUp = catchUpFor({
    moments: live.moments,
    headline: live.headline,
    fromMs: 0,
    toMs: Number.POSITIVE_INFINITY,
    selfMemberId,
    listenerStates: [live.listener],
  });

  return catchUp.headline === null && catchUp.lines.length === 0 ? null : catchUp;
};

export const doorwayStillOpen = (live: CallLiveState) => stillOpenCount(live.agenda);
