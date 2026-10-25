import type { CallListenerState } from "@reintersect/effect/schema/callLive";
import type { ListenerState, TrackSocketState } from "./types";
import { HashSet, Option } from "effect";

export const INITIAL_STATE: ListenerState = {
  tracks: HashSet.empty(),
  downTracks: HashSet.empty(),
  tracksSeen: HashSet.empty(),
  pausedSinceMs: Option.none(),
  pausedMs: 0,
  published: "listening",
  deepgramDropReported: false,
};

export const withTrackStarted = (trackSid: string) => (state: ListenerState) => ({
  ...state,
  tracks: HashSet.add(state.tracks, trackSid),
  tracksSeen: HashSet.add(state.tracksSeen, trackSid),
});

export const withTrackSocket =
  (trackSid: string, socket: TrackSocketState) => (state: ListenerState) => ({
    ...state,
    downTracks:
      socket === "down"
        ? HashSet.add(state.downTracks, trackSid)
        : HashSet.remove(state.downTracks, trackSid),
  });

export const withoutTrack = (trackSid: string) => (state: ListenerState) => ({
  ...state,
  tracks: HashSet.remove(state.tracks, trackSid),
  downTracks: HashSet.remove(state.downTracks, trackSid),
});

const derivedState = ({ tracks, downTracks }: ListenerState): CallListenerState =>
  HashSet.size(tracks) > 0 && HashSet.every(tracks, (trackSid) => HashSet.has(downTracks, trackSid))
    ? "paused"
    : "listening";

export const withPauseAccounting = (state: ListenerState, nowMs: number): ListenerState => {
  const published = derivedState(state);

  if (published === state.published) return state;

  return published === "paused"
    ? { ...state, published, pausedSinceMs: Option.some(nowMs) }
    : {
        ...state,
        published,
        pausedSinceMs: Option.none(),
        pausedMs:
          state.pausedMs +
          Option.match(state.pausedSinceMs, { onNone: () => 0, onSome: (since) => nowMs - since }),
      };
};
