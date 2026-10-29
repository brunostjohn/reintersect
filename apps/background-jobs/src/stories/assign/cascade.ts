import type {
  ApplyAssignment,
  AssignCascadeOptions,
  CascadeOutcome,
  CascadeRule,
  CascadeUnit,
  ScoredStory,
} from "./types.ts";
import { ParsedStoryGate, parseStoryGate, STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, Option, Record } from "effect";
import { applyCascade } from "./apply.ts";
import { loadCandidateStories } from "./candidates.ts";
import { decideUnit, mergeWindowSignals, windowSignalsOf } from "./decide.ts";
import { judgeAssignment } from "./judge.ts";
import { loadJudgeStories } from "./labels.ts";
import { loadVoteRoom } from "./neighborhood.ts";
import { roomGateOf } from "./rows.ts";
import { STORY_ASSIGN_JUDGE_CONCURRENCY } from "./thresholds.ts";
import { CascadeDecision } from "./types.ts";
import { loadJudgedUnitLabels } from "./unitLabels.ts";
import { loadCascadeUnits } from "./units.ts";
import { centroidMediansOf } from "./vote.ts";

interface JudgedUnit {
  readonly unit: CascadeUnit;
  readonly candidates: ReadonlyArray<ScoredStory>;
}

interface PlacedAssignment extends ApplyAssignment {
  readonly rule: CascadeRule;
}

const placedOf = (assignment: PlacedAssignment, sink: boolean) => Option.some({ assignment, sink });

const EMPTY_OUTCOME: CascadeOutcome = {
  assignments: [],
  windowSignals: [],
  rejudge: [],
  poolGrowth: HashMap.empty(),
};

export const runAssignCascade = Effect.fn("stories.assign.cascade")(function* ({
  organizationId,
  roomKey,
  unitKeys,
  onlyStoryIds,
  voteRoom,
}: AssignCascadeOptions) {
  const room = yield* roomGateOf(roomKey);
  const units = yield* loadCascadeUnits({ organizationId, roomKey, unitKeys });

  if (!Array.isNonEmptyReadonlyArray(units)) return EMPTY_OUTCOME;

  const loaded = yield* loadCandidateStories({ organizationId, roomKey });
  const candidates = Option.match(Option.fromNullable(onlyStoryIds), {
    onNone: () => loaded,
    onSome: (storyIds) => Array.filter(loaded, ({ storyId }) => Array.contains(storyIds, storyId)),
  });
  const { edgesByUnit, vectors, crossRooms } = yield* Option.match(Option.fromNullable(voteRoom), {
    onNone: () =>
      loadVoteRoom({
        organizationId,
        roomKey,
        unitKeys: Array.map(units, ({ unitKey }) => unitKey),
        candidates: loaded,
        targetStories: candidates,
      }),
    onSome: (preloaded) => Effect.succeed(preloaded),
  });

  const centroidMedians = centroidMediansOf({
    ownVectors: vectors,
    crossRooms,
    candidates: loaded,
  });
  const decisions = Array.map(units, (unit) => ({
    unit,
    decision: decideUnit({
      unit,
      edges: Option.getOrElse(Record.get(edgesByUnit, unit.unitKey), () => []),
      crossRooms,
      candidates,
      centroidMedians,
    }),
  }));

  const judged = Array.filterMap(decisions, ({ unit, decision }) =>
    CascadeDecision.$match(decision, {
      Judge: ({ candidates: shortlist }) =>
        Option.some<JudgedUnit>({ unit, candidates: shortlist }),
      Assign: () => Option.none(),
      Absorb: () => Option.none(),
      Keep: () => Option.none(),
      Pool: () => Option.none(),
      Gone: () => Option.none(),
      Skip: () => Option.none(),
    }),
  );
  const privacy = Option.exists(room, (gate) =>
    ParsedStoryGate.$match(parseStoryGate(gate), {
      Circle: () => false,
      Pair: () => true,
      AgentChat: () => true,
      Member: () => true,
    }),
  );
  const judgeStories = yield* loadJudgeStories({
    organizationId,
    storyIds: Array.flatMap(judged, ({ candidates: shortlist }) =>
      Array.map(shortlist, ({ storyId }) => storyId),
    ),
    gateKeys: [STORY_UNGATED_KEY, ...Option.toArray(room)],
  });
  const unitLabels = yield* loadJudgedUnitLabels({
    organizationId,
    refs: Array.map(judged, ({ unit }) => ({
      sourceKey: unit.unitKey,
      kind: unit.kind,
      id: unit.sourceId,
    })),
  });
  const storiesById = HashMap.fromIterable(Array.map(judgeStories, (story) => [story.id, story]));

  const verdicts = yield* Effect.forEach(
    judged,
    ({ unit, candidates: shortlist }) =>
      Option.match(
        Option.all({
          label: HashMap.get(unitLabels, unit.unitKey),
          stories: Option.liftPredicate(
            Array.filterMap(shortlist, ({ storyId }) => HashMap.get(storiesById, storyId)),
            Array.isNonEmptyArray,
          ),
        }),
        {
          onNone: () => Effect.succeed(Option.none<PlacedAssignment>()),
          onSome: ({ label, stories }) =>
            judgeAssignment({
              organizationId,
              privacy,
              input: {
                unit: {
                  kind: unit.kind,
                  title: label.title,
                  line: label.line,
                  startedAt: unit.startedAt,
                  lastActivityAt: unit.lastActivityAt,
                  place: label.place,
                },
                stories,
              },
            }).pipe(
              Effect.map(({ assigned, confidence }) =>
                Option.map(
                  assigned,
                  (storyId): PlacedAssignment => ({
                    unit,
                    storyId,
                    rule: "judge",
                    score: confidence,
                  }),
                ),
              ),
              Effect.catchTag("StoryTaskFailedError", (error) =>
                Effect.logWarning("Couldn't judge a story assignment; the unit stays pooled", {
                  unitKey: unit.unitKey,
                  reason: error.reason,
                  model: error.model,
                }).pipe(Effect.as(Option.none<PlacedAssignment>())),
              ),
            ),
        },
      ),
    { concurrency: STORY_ASSIGN_JUDGE_CONCURRENCY },
  ).pipe(Effect.map(Array.getSomes));

  const direct = Array.filterMap(decisions, ({ unit, decision }) =>
    CascadeDecision.$match(decision, {
      Assign: ({ storyId, rule, score }) => placedOf({ unit, storyId, rule, score }, false),
      Absorb: ({ storyId, score }) => placedOf({ unit, storyId, rule: "similar", score }, true),
      Keep: () => Option.none(),
      Pool: () => Option.none(),
      Judge: () => Option.none(),
      Gone: () => Option.none(),
      Skip: () => Option.none(),
    }),
  );
  const placed = [...direct, ...Array.map(verdicts, (assignment) => ({ assignment, sink: false }))];

  const applied = yield* applyCascade({
    organizationId,
    assignments: Array.map(placed, ({ assignment }) => assignment),
    refreshed: Array.filter(units, ({ eligible }) => eligible),
    gone: Array.filterMap(decisions, ({ unit, decision }) =>
      Option.liftPredicate(unit.unitKey, () => CascadeDecision.$is("Gone")(decision)),
    ),
  });

  const pooled =
    Array.filter(decisions, ({ decision }) => CascadeDecision.$is("Pool")(decision)).length +
    judged.length -
    verdicts.length;

  yield* Effect.annotateCurrentSpan({
    "stories.assign.units": units.length,
    "stories.assign.placed": placed.length,
    "stories.assign.judged": judged.length,
    "stories.assign.pooled": pooled,
    "stories.assign.regates": applied.regates.length,
  });

  return {
    assignments: Array.map(placed, ({ assignment: { unit, storyId, rule, score }, sink }) => ({
      unitKey: unit.unitKey,
      storyId,
      rule,
      score,
      sink,
    })),
    windowSignals: mergeWindowSignals([
      ...Array.flatMap(decisions, ({ unit, decision }) => windowSignalsOf(unit, decision)),
      ...Array.flatMap(verdicts, ({ unit, storyId, rule, score }) =>
        windowSignalsOf(unit, CascadeDecision.Assign({ storyId, rule, score })),
      ),
      ...Array.map(applied.decisionStoryIds, (storyId) => ({
        storyId,
        urgency: "urgent" as const,
      })),
    ]),
    rejudge: Array.filterMap(decisions, ({ unit, decision }) =>
      Option.liftPredicate(
        unit.unitKey,
        () => CascadeDecision.$is("Keep")(decision) && decision.rejudge,
      ),
    ),
    poolGrowth: HashMap.make([roomKey, pooled]),
  } satisfies CascadeOutcome;
});
