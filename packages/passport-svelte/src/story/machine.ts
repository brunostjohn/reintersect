import type { StoryMode } from "#types.ts";
import type { StoryEndedBy, StorySegment, StorySegmentKind, StoryState } from "./types";
import { Data, type Record } from "effect";

type NoFields = Record.ReadonlyRecord<never, never>;

export type StoryEvent = Data.TaggedEnum<{
  Tick: { readonly dtMs: number };
  Next: NoFields;
  Prev: NoFields;
  Hold: NoFields;
  Release: NoFields;
  TogglePause: NoFields;
  Skip: NoFields;
  Hidden: NoFields;
  Visible: NoFields;
  Explore: NoFields;
  BackToCover: NoFields;
}>;

export const StoryEvent = Data.taggedEnum<StoryEvent>();

export type StoryEffect = Data.TaggedEnum<{
  Started: NoFields;
  Completed: {
    readonly endedBy: StoryEndedBy;
    readonly lastSegment: StorySegmentKind;
    readonly durationMs: number;
  };
}>;

export const StoryEffect = Data.taggedEnum<StoryEffect>();

export const initialStoryState = (mode: StoryMode): StoryState => ({
  index: 0,
  elapsedMs: 0,
  playedMs: 0,
  paused: false,
  held: false,
  hidden: false,
  mode,
  started: false,
  completed: mode !== "story",
});

export const isPlaying = (state: StoryState) =>
  state.mode === "story" && state.started && !state.paused && !state.held && !state.hidden;

const settle = (state: StoryState, effects: ReadonlyArray<StoryEffect> = []) => ({
  state,
  effects,
});

const inStory = (state: StoryState, change: Partial<StoryState>) =>
  settle(state.mode === "story" ? { ...state, ...change } : state);

interface ToCoverOptions {
  readonly segments: ReadonlyArray<StorySegment>;
  readonly state: StoryState;
  readonly endedBy: StoryEndedBy;
  readonly effects?: ReadonlyArray<StoryEffect>;
}

const toCover = ({ segments, state, endedBy, effects = [] }: ToCoverOptions) =>
  settle({ ...state, mode: "cover", paused: false, held: false, completed: true }, [
    ...effects,
    ...(state.completed || !state.started
      ? []
      : [
          StoryEffect.Completed({
            endedBy,
            lastSegment: segments[state.index].kind,
            durationMs: Math.round(state.playedMs),
          }),
        ]),
  ]);

const tick = (segments: ReadonlyArray<StorySegment>, state: StoryState, dtMs: number) => {
  if (state.mode !== "story") return settle(state);

  const effects = state.started ? [] : [StoryEffect.Started()];
  const ticked = state.started ? state : { ...state, started: true };

  if (!isPlaying(ticked) || dtMs <= 0) return settle(ticked, effects);

  const advanced = {
    ...ticked,
    elapsedMs: state.elapsedMs + dtMs,
    playedMs: state.playedMs + dtMs,
  };
  const { durationMs } = segments[state.index];

  if (advanced.elapsedMs < durationMs) return settle(advanced, effects);
  if (state.index === segments.length - 1) {
    return toCover({
      segments,
      state: { ...advanced, elapsedMs: durationMs },
      endedBy: "finished",
      effects,
    });
  }

  return settle(
    { ...advanced, index: state.index + 1, elapsedMs: advanced.elapsedMs - durationMs },
    effects,
  );
};

const next = (segments: ReadonlyArray<StorySegment>, state: StoryState) => {
  if (state.mode !== "story") return settle(state);
  if (state.index === segments.length - 1) return toCover({ segments, state, endedBy: "finished" });

  return settle({ ...state, index: state.index + 1, elapsedMs: 0 });
};

export interface ReduceStoryOptions {
  readonly segments: ReadonlyArray<StorySegment>;
  readonly state: StoryState;
  readonly event: StoryEvent;
}

export const reduceStory = ({ segments, state, event }: ReduceStoryOptions) =>
  StoryEvent.$match(event, {
    Tick: ({ dtMs }) => tick(segments, state, dtMs),
    Next: () => next(segments, state),
    Prev: () => inStory(state, { index: Math.max(0, state.index - 1), elapsedMs: 0 }),
    Hold: () => inStory(state, { held: true }),
    Release: () => settle(state.held ? { ...state, held: false } : state),
    TogglePause: () => inStory(state, { paused: !state.paused }),
    Skip: () =>
      state.mode === "story" ? toCover({ segments, state, endedBy: "skipped" }) : settle(state),
    Hidden: () => settle(state.hidden ? state : { ...state, hidden: true }),
    Visible: () => settle(state.hidden ? { ...state, hidden: false } : state),
    Explore: () => settle(state.mode === "cover" ? { ...state, mode: "map" } : state),
    BackToCover: () => settle(state.mode === "map" ? { ...state, mode: "cover" } : state),
  });
