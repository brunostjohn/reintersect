import type { JudgeCallRecord, ReplayState, ThemeJudgeStage } from "#evals/stories/themes/types";
import type { SourceLabel } from "#stories/assign/types";
import type {
  DetectionRoom,
  SameRunCreations,
  StoryCreationCandidate,
} from "#stories/themes/types";
import type { StoryUnitDraft } from "#stories/units/types";
import { Array, Effect, Either, type HashMap, HashSet } from "effect";
import { joinReplayStory, recordEvent } from "#evals/stories/themes/apply";
import { replayJudgeStories } from "#evals/stories/themes/state";
import {
  applyDuplicateGroups,
  dedupeCreationOf,
  liveRoomStories,
  mergeOverlappingCreations,
  needsDuplicateCheck,
} from "#stories/themes/dedupe";
import { dedupePrompt } from "#stories/themes/dedupePrompt";
import { roomPrivacy } from "#stories/themes/judgeInput";

export interface CheckReplayRunOptions<E, R> {
  readonly stage: ThemeJudgeStage<E, R>;
  readonly organizationId: string;
  readonly labels: HashMap.HashMap<string, SourceLabel>;
  readonly drafts: HashMap.HashMap<string, StoryUnitDraft>;
  readonly room: DetectionRoom;
  readonly week: number;
  readonly creations: ReadonlyArray<StoryCreationCandidate>;
}

interface RecordFoldsOptions {
  readonly room: DetectionRoom;
  readonly week: number;
  readonly before: ReadonlyArray<StoryCreationCandidate>;
  readonly after: ReadonlyArray<StoryCreationCandidate>;
}

const headUnitKey = ({ units }: StoryCreationCandidate) => Array.headNonEmpty(units).unitKey;

const recordFolds = (state: ReplayState, { room, week, before, after }: RecordFoldsOptions) => {
  const kept = HashSet.fromIterable(Array.map(after, headUnitKey));

  return Array.reduce(
    Array.filter(before, (creation) => !HashSet.has(kept, headUnitKey(creation))),
    state,
    (current, creation) =>
      recordEvent(current, {
        kind: "folded",
        roomKey: room.roomKey,
        week,
        storyId: null,
        unitKeys: Array.map(creation.units, ({ unitKey }) => unitKey),
      }),
  );
};

export const checkReplayRun = Effect.fn("evals.stories.themes.sameRun")(function* <E, R>(
  state: ReplayState,
  { stage, organizationId, labels, drafts, room, week, creations }: CheckReplayRunOptions<E, R>,
) {
  const guarded = mergeOverlappingCreations(creations);
  const stories = liveRoomStories(room);
  const folds = { room, week, before: creations };

  if (!needsDuplicateCheck({ creations: guarded, stories })) {
    return { state: recordFolds(state, { ...folds, after: guarded }), creations: guarded };
  }

  const request = {
    organizationId,
    creations: Array.map(guarded, (creation) => dedupeCreationOf(creation, labels)),
    stories: replayJudgeStories({
      state,
      roomGate: room.gate,
      drafts,
      labels,
      storyIds: Array.map(stories, ({ storyId }) => storyId),
    }),
    privacy: roomPrivacy(room.gate),
  };
  const prompt = dedupePrompt(request);
  const answer = yield* stage.checkSameRun(request, state);

  const check: JudgeCallRecord = {
    week,
    roomKey: room.roomKey,
    clusters: guarded.length,
    promptChars: prompt.instructions.length + prompt.user.length,
    ...Either.match(answer, {
      onLeft: ({ model, costUsd, reason }) => ({
        model,
        costUsd,
        latencyMs: 0,
        repaired: false,
        failed: true,
        reason,
      }),
      onRight: ({ model, costUsd, latencyMs, repaired }) => ({
        model,
        costUsd,
        latencyMs,
        repaired,
        failed: false,
        reason: null,
      }),
    }),
  };
  const applied: SameRunCreations = Either.match(answer, {
    onLeft: () => ({ creations: guarded, joins: [] }),
    onRight: ({ groups }) => applyDuplicateGroups({ creations: guarded, stories, groups }),
  });
  const recorded: ReplayState = { ...state, checks: [...state.checks, check] };
  const joined = Array.reduce(applied.joins, recorded, (current, { storyId, units }) =>
    joinReplayStory(current, { roomKey: room.roomKey, week, storyId, units }),
  );

  return {
    state: recordFolds(joined, { ...folds, after: applied.creations }),
    creations: applied.creations,
  };
});
