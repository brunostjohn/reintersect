import type { CallParticipantView } from "$lib/components/calls/types";
import { Array, Order } from "effect";

export const PIP_TILE_LIMIT = 4;

const first = (predicate: (participant: CallParticipantView) => boolean) =>
  Order.reverse(Order.mapInput(Order.boolean, predicate));

export const pipTiles = (
  participants: readonly CallParticipantView[],
  pinnedIdentity: string | null,
) => {
  const [others, self] = Array.partition(participants, (participant) => participant.isLocal);
  const ordered = [
    ...Array.sortBy(
      first((participant) => participant.identity === pinnedIdentity),
      first((participant) => participant.isSpeaking),
      first((participant) => participant.cameraTrack !== null),
    )(others),
    ...self,
  ];
  const tiles = Array.take(ordered, PIP_TILE_LIMIT);

  return { tiles, overflow: ordered.length - tiles.length };
};
