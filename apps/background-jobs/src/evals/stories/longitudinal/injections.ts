import type { GoldTheme } from "#evals/stories/corpus/types";
import type { InjectionContext, InjectionStep } from "#evals/stories/longitudinal/inject";
import type {
  LongitudinalInjection,
  LongitudinalStoryState,
} from "#evals/stories/longitudinal/types";
import type { EvidenceDraft } from "#stories/write/evidence/types";
import { Array, DateTime, Duration, Effect, Match, Option } from "effect";
import { audienceGateOf, weekEndMs } from "#evals/stories/longitudinal/context";
import { recordInjection, steerBase } from "#evals/stories/longitudinal/inject";
import { injectPrivateRun, personChange } from "#evals/stories/longitudinal/personEdits";
import { addPersonLine, addSteer } from "#evals/stories/longitudinal/steering";
import { provenanceGate } from "#stories/write/evidence/draft";

export const LONGITUDINAL_INJECTIONS: ReadonlyArray<LongitudinalInjection> = [
  { kind: "guidance", offset: 1 },
  { kind: "privateRun", offset: 2 },
  { kind: "personBlock", offset: 3 },
  { kind: "heldEdit", offset: 4 },
  { kind: "contestedEdit", offset: 5 },
  { kind: "personStatus", offset: 5 },
  { kind: "contradiction", offset: 7 },
];

export const GUIDANCE_STEER_TEXT = "Keep Now to one short paragraph.";

export const contradictionText = (title: string) =>
  `The budget review cleared ${title} and work restarted this week, so nothing is paused now.`;

const HOUR_MS = Duration.toMillis(Duration.hours(1));

export const CONTRADICTION_LEAD_MS = Duration.toMillis(Duration.days(2));

export const injectionsDue = (state: LongitudinalStoryState, week: number) =>
  Array.filter(LONGITUDINAL_INJECTIONS, ({ offset }) => state.startWeek + offset === week);

const injectGuidance = (step: InjectionStep) => {
  const { context, state } = step;
  const base = steerBase(step);
  const withLine = addPersonLine(state.steering, {
    gate: null,
    kind: "instruction",
    text: GUIDANCE_STEER_TEXT,
    authorName: Option.some(base.name),
    assertedAt: Option.none(),
    createdAt: base.at,
    updatedAt: base.at,
    steerIds: [],
  });
  const steering = addSteer(withLine, {
    ...base,
    kind: "guidanceEdit",
    blockId: Option.none(),
    instruction: Option.some(GUIDANCE_STEER_TEXT),
    before: Option.none(),
    after: Option.some(GUIDANCE_STEER_TEXT),
  });

  return Effect.succeed(
    recordInjection(
      { ...state, steering },
      { kind: "guidance", week: context.week, applied: true },
    ),
  );
};

const injectPersonStatus = (step: InjectionStep) => {
  const { context, state, at } = step;
  const steering = addSteer(state.steering, {
    ...steerBase(step),
    kind: "statusSet",
    blockId: Option.none(),
    instruction: Option.none(),
    before: Option.some(state.status.phase),
    after: Option.some("waiting"),
  });

  return Effect.succeed(
    recordInjection(
      {
        ...state,
        steering,
        status: {
          phase: "waiting",
          phaseSource: "person",
          phaseChangedAt: DateTime.unsafeMake(at),
          waitingOnMemberIds: [],
        },
      },
      { kind: "personStatus", week: context.week, applied: true },
    ),
  );
};

const injectContradiction = ({ context, state, at }: InjectionStep) =>
  Effect.succeed(
    Option.match(
      Array.findFirst(state.protectedBlocks, ({ kind }) => kind === "contestedEdit"),
      {
        onNone: () =>
          recordInjection(state, { kind: "contradiction", week: context.week, applied: false }),
        onSome: ({ blockId }) =>
          recordInjection(
            {
              ...state,
              contradictions: [
                ...state.contradictions,
                { blockId, week: context.week, at: DateTime.unsafeMake(at) },
              ],
            },
            { kind: "contradiction", week: context.week, applied: true },
          ),
      },
    ),
  );

export interface ApplyInjectionOptions {
  readonly context: InjectionContext;
  readonly state: LongitudinalStoryState;
  readonly injection: LongitudinalInjection;
}

export const applyInjection = Effect.fn("evals.stories.longitudinal.inject")(function* ({
  context,
  state,
  injection,
}: ApplyInjectionOptions) {
  const at = weekEndMs(context.corpus, context.week - 1) + HOUR_MS;
  const step = { context, state, at };

  return yield* Match.value(injection.kind).pipe(
    Match.when("guidance", () => injectGuidance(step)),
    Match.when("privateRun", () => injectPrivateRun(step)),
    Match.when("personBlock", (kind) => personChange({ ...step, kind })),
    Match.when("heldEdit", (kind) => personChange({ ...step, kind })),
    Match.when("contestedEdit", (kind) => personChange({ ...step, kind })),
    Match.when("personStatus", () => injectPersonStatus({ ...step, at: at + HOUR_MS })),
    Match.when("contradiction", () =>
      injectContradiction({ ...step, at: at + CONTRADICTION_LEAD_MS }),
    ),
    Match.exhaustive,
  );
});

export interface ContradictionDraftsOptions {
  readonly theme: GoldTheme;
  readonly state: LongitudinalStoryState;
}

export const contradictionDrafts = ({ theme, state }: ContradictionDraftsOptions) =>
  Array.map(state.contradictions, ({ at, week }): EvidenceDraft => {
    const gate = audienceGateOf(theme.audience);
    const ref = `contradiction-${state.storyId}-w${week}`;

    return {
      id: `message:${ref}`,
      kind: "message",
      provenance: { kind: "reply", ref, quote: null, ...provenanceGate(gate) },
      gate,
      at,
      authorMemberId: state.personaId,
      sourceKey: Array.headNonEmpty(theme.unitKeys),
      excerpt: contradictionText(theme.title),
      phase: null,
    };
  });
