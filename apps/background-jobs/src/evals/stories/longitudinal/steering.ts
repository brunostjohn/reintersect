import type { StoryGate } from "@reintersect/effect/schema";
import type { EvalGuidanceLine, EvalSteer, EvalSteering } from "#evals/stories/longitudinal/types";
import type { DistillLine, DistillSteer, GuidanceGate, GuidancePlan } from "#stories/distill/types";
import type { StoryGuidanceLine, StoryRecentEdit } from "#stories/write/types";
import { STORY_GUIDANCE_MAX_CHARS, STORY_GUIDANCE_MAX_LINES } from "@reintersect/zero/mutations";
import { Array, DateTime, Option, Order, pipe, String } from "effect";
import { STORY_DISTILL_MAX_STEERS } from "#stories/distill/contract";
import {
  STORY_DELETION_WINDOW_DAYS,
  STORY_RECENT_DELETIONS_MAX,
  STORY_RECENT_EDITS_MAX,
} from "#stories/write/steering";
import { StoryGuidanceOrigin } from "#stories/write/types";
import { SENTENCE_BREAK } from "#voice/check";

export const NO_STEERING: EvalSteering = { steers: [], lines: [] };

const NEWEST_STEER_FIRST = Order.reverse(Order.mapInput(DateTime.Order, ({ at }: EvalSteer) => at));

const NEWEST_LINE_FIRST = Order.reverse(
  Order.mapInput(DateTime.Order, ({ createdAt }: EvalGuidanceLine) => createdAt),
);

const OLDEST_STEER_FIRST = Order.mapInput(DateTime.Order, ({ at }: EvalSteer) => at);

const OLDEST_LINE_FIRST = Order.mapInput(
  DateTime.Order,
  ({ createdAt }: EvalGuidanceLine) => createdAt,
);

const inScope = (gates: ReadonlyArray<StoryGate | null>) => (gate: StoryGate | null) =>
  Array.contains(gates, gate);

export const addSteer = (steering: EvalSteering, steer: Omit<EvalSteer, "id" | "distilled">) => ({
  ...steering,
  steers: [
    ...steering.steers,
    { ...steer, id: `steer-${steering.steers.length + 1}`, distilled: false },
  ],
});

export const addPersonLine = (
  steering: EvalSteering,
  line: Omit<EvalGuidanceLine, "id" | "active">,
) => ({
  ...steering,
  lines: [...steering.lines, { ...line, id: `line-${steering.lines.length + 1}`, active: true }],
});

const keptLines = (lines: ReadonlyArray<EvalGuidanceLine>) => {
  const [, placed] = Array.mapAccum(
    Array.take(lines, STORY_GUIDANCE_MAX_LINES),
    0,
    (chars, line) => [chars + line.text.length, { line, chars: chars + line.text.length }] as const,
  );

  return Array.map(
    Array.takeWhile(placed, ({ chars }) => chars <= STORY_GUIDANCE_MAX_CHARS),
    ({ line }) => line,
  );
};

const originOf = (steering: EvalSteering, line: EvalGuidanceLine) =>
  Option.match(line.authorName, {
    onSome: (name) => StoryGuidanceOrigin.Person({ name, at: line.updatedAt }),
    onNone: () =>
      Option.match(
        Array.head(
          Array.sort(
            Array.filter(steering.steers, ({ id }) => Array.contains(line.steerIds, id)),
            NEWEST_STEER_FIRST,
          ),
        ),
        {
          onNone: () => StoryGuidanceOrigin.Distilled({ at: line.createdAt }),
          onSome: ({ name, kind, at }) => StoryGuidanceOrigin.Steer({ name, kind, at }),
        },
      ),
  });

const recentEdit = (steer: EvalSteer): StoryRecentEdit => ({
  kind: steer.kind,
  name: steer.name,
  blockId: steer.blockId,
  instruction: steer.instruction,
  before: steer.before,
  after: steer.after,
  at: steer.at,
});

export interface PassSteeringOptions {
  readonly steering: EvalSteering;
  readonly gates: ReadonlyArray<StoryGate>;
  readonly now: DateTime.Utc;
}

export const passSteering = ({ steering, gates, now }: PassSteeringOptions) => {
  const scope = inScope([null, ...gates]);
  const windowStart = DateTime.subtract(now, { days: STORY_DELETION_WINDOW_DAYS });
  const steers = Array.sort(
    Array.filter(
      steering.steers,
      ({ gate, at }) => scope(gate) && DateTime.lessThanOrEqualTo(at, now),
    ),
    NEWEST_STEER_FIRST,
  );
  const deletions = Array.filter(
    steers,
    ({ kind, before, after, at }) =>
      kind === "edit" &&
      Option.isSome(before) &&
      Option.isNone(after) &&
      DateTime.greaterThanOrEqualTo(at, windowStart),
  );
  const lines = Array.flatMap([null, ...gates], (gate) =>
    keptLines(
      Array.sort(
        Array.filter(steering.lines, (line) => line.active && line.gate === gate),
        NEWEST_LINE_FIRST,
      ),
    ),
  );

  return {
    guidance: Array.map(
      lines,
      (line): StoryGuidanceLine => ({
        kind: line.kind,
        text: line.text,
        assertedAt: line.assertedAt,
        origin: originOf(steering, line),
      }),
    ),
    edits: Array.map(
      Array.sort(
        Array.dedupeWith(
          [
            ...Array.take(
              Array.filter(steers, ({ distilled }) => !distilled),
              STORY_RECENT_EDITS_MAX,
            ),
            ...Array.take(deletions, STORY_RECENT_DELETIONS_MAX),
          ],
          (left, right) => left.id === right.id,
        ),
        NEWEST_STEER_FIRST,
      ),
      recentEdit,
    ),
    deletedSentences: Array.flatMap(deletions, ({ before, at }) =>
      pipe(
        Option.getOrElse(before, () => "").split(SENTENCE_BREAK),
        Array.map((text) => text.trim()),
        Array.filter(String.isNonEmpty),
        Array.map((text) => ({ text, at })),
      ),
    ),
  };
};

export interface SteeringChangesOptions {
  readonly steering: EvalSteering;
  readonly covered: (gate: StoryGate | null) => boolean;
  readonly since: DateTime.Utc;
}

export const steeringChangesSince = ({ steering, covered, since }: SteeringChangesOptions) => ({
  steers: Array.filter(
    steering.steers,
    ({ gate, at }) => covered(gate) && DateTime.greaterThan(at, since),
  ).length,
  guidance: Array.filter(
    steering.lines,
    ({ gate, updatedAt }) => covered(gate) && DateTime.greaterThan(updatedAt, since),
  ).length,
});

const distillLine = (line: EvalGuidanceLine, index: number): DistillLine => ({
  id: line.id,
  key: `g${index + 1}`,
  kind: line.kind,
  text: line.text,
  byPerson: Option.isSome(line.authorName),
  assertedAt: line.assertedAt,
  createdAt: line.createdAt,
  updatedAt: DateTime.toDateUtc(line.updatedAt),
  steerIds: line.steerIds,
});

const distillSteer = (steer: EvalSteer, index: number): DistillSteer => ({
  id: steer.id,
  key: `s${index + 1}`,
  kind: steer.kind,
  name: steer.name,
  region: steer.region,
  instruction: steer.instruction,
  before: steer.before,
  after: steer.after,
  at: steer.at,
});

export const guidanceGates = (steering: EvalSteering) => {
  const pending = Array.sort(
    Array.filter(steering.steers, ({ distilled }) => !distilled),
    OLDEST_STEER_FIRST,
  );

  return Array.map(
    Array.dedupe(Array.map(pending, ({ gate }) => gate)),
    (gate): GuidanceGate => ({
      gate,
      lines: Array.map(
        Array.sort(
          Array.filter(steering.lines, (line) => line.active && line.gate === gate),
          OLDEST_LINE_FIRST,
        ),
        distillLine,
      ),
      steers: Array.map(
        Array.take(
          Array.filter(pending, (steer) => steer.gate === gate),
          STORY_DISTILL_MAX_STEERS,
        ),
        distillSteer,
      ),
    }),
  );
};

export interface ApplyGuidancePlanOptions {
  readonly steering: EvalSteering;
  readonly guidance: GuidanceGate;
  readonly plan: GuidancePlan;
  readonly at: DateTime.Utc;
}

export const applyGuidancePlan = ({ steering, guidance, plan, at }: ApplyGuidancePlanOptions) => {
  const distilled = Array.map(guidance.steers, ({ id }) => id);
  const updated = Array.map(steering.lines, (line) =>
    Option.match(
      Array.findFirst(plan.updates, ({ id }) => id === line.id),
      {
        onNone: () =>
          Array.some(plan.retires, ({ id }) => id === line.id) ? { ...line, active: false } : line,
        onSome: (update) => ({
          ...line,
          text: update.text,
          steerIds: update.steerIds,
          assertedAt: update.assertedAt,
          updatedAt: at,
        }),
      },
    ),
  );
  const added = Array.map(
    plan.adds,
    (add, index): EvalGuidanceLine => ({
      id: `line-${steering.lines.length + index + 1}`,
      gate: guidance.gate,
      kind: add.kind,
      text: add.text,
      authorName: Option.none(),
      assertedAt: add.assertedAt,
      createdAt: at,
      updatedAt: at,
      steerIds: add.steerIds,
      active: true,
    }),
  );

  return {
    steers: Array.map(steering.steers, (steer) =>
      Array.contains(distilled, steer.id) ? { ...steer, distilled: true } : steer,
    ),
    lines: [...updated, ...added],
  };
};
