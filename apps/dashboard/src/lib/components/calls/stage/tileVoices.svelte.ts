import type { CallRoomView } from "$lib/components/calls/room/types";
import type { CallParticipantView } from "$lib/components/calls/types";
import { getContext, setContext } from "svelte";
import {
  currentVoiceIdentity,
  oneFacePerPerson,
  voicesOfDevice,
} from "$lib/components/calls/room/liveSpeakers";

const TILE_VOICES_KEY = Symbol("tileVoices");

export const GROUPED_MIN = 2;

type TileVoicesSource = () => Pick<CallRoomView, "voices" | "transcript">;

export const provideTileVoices = (source: TileVoicesSource) => setContext(TILE_VOICES_KEY, source);

export const useTileVoices = (
  participant: () => Pick<CallParticipantView, "identity" | "roomDevice">,
) => {
  const source = getContext<TileVoicesSource | undefined>(TILE_VOICES_KEY);

  const voices = $derived(
    source === undefined ? [] : voicesOfDevice(source().voices, participant().identity),
  );
  const current = $derived(
    source === undefined || voices.length === 0
      ? null
      : currentVoiceIdentity({ lines: source().transcript, voices }),
  );
  const grouped = $derived(
    participant().roomDevice || oneFacePerPerson(voices).length >= GROUPED_MIN,
  );

  return {
    get voices() {
      return voices;
    },
    get current() {
      return current;
    },
    get grouped() {
      return grouped;
    },
  };
};

export const useDeviceVoices = () => {
  const source = getContext<TileVoicesSource | undefined>(TILE_VOICES_KEY);

  return (identity: string) =>
    source === undefined ? [] : voicesOfDevice(source().voices, identity);
};
