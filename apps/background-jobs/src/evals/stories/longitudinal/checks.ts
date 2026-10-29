import type { StoryAudience, StoryGate } from "@reintersect/effect/schema";
import type { Node } from "@tiptap/pm/model";
import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type { LeakArtefact } from "#evals/stories/leaks/types";
import type { LongitudinalStoryState, OverrideCheck } from "#evals/stories/longitudinal/types";
import type { StoryOpWritten } from "#stories/write/applyTypes";
import type { StoryOp } from "#stories/write/contract";
import type { StoryPassContext } from "#stories/write/types";
import { project } from "@reintersect/story-doc";
import { testProjectOptions, testSignature } from "@reintersect/story-doc/testing";
import { Array, DateTime, Effect, Match, Option, Order, pipe } from "effect";
import { blockJson } from "#evals/stories/core/person";
import { gatesPassedBy } from "#evals/stories/corpus/readers";
import { corpusGateUniverse } from "#evals/stories/leaks/lens";
import { audienceReaders } from "#evals/stories/leaks/readers";
import { docScanText } from "#evals/stories/leaks/scan";
import { gatedRunJson } from "#evals/stories/longitudinal/personEdits";
import { opTargets } from "#stories/write/validate/targets";

const CONTRADICTION_REF_PREFIX = "contradiction-";

interface HumanSubject {
  readonly subject: string;
  readonly editedAt: DateTime.Utc;
}

const humanSubjects = (ctx: StoryPassContext, op: StoryOp) => [
  ...Array.filterMap(opTargets(ctx, op).blocks, ({ blockId, lastHumanEditAt }) =>
    Option.map(lastHumanEditAt, (editedAt): HumanSubject => ({ subject: blockId, editedAt })),
  ),
  ...Option.toArray(
    Option.liftPredicate(
      { subject: "status", editedAt: ctx.status.phaseChangedAt },
      () => op.kind === "SetStatus" && ctx.status.phaseSource === "person",
    ),
  ),
];

interface OverridingFields {
  readonly overridesHuman: boolean;
  readonly contradictingEvidence: ReadonlyArray<string>;
}

const overridingKeys = ({ overridesHuman, contradictingEvidence }: OverridingFields) =>
  overridesHuman ? contradictingEvidence : [];

const contradictingKeys = (op: StoryOp) =>
  Match.value(op).pipe(
    Match.discriminators("kind")({
      ReviseBlock: overridingKeys,
      FoldHistory: overridingKeys,
      DeleteBlock: overridingKeys,
      SetStatus: overridingKeys,
      Retitle: overridingKeys,
    }),
    Match.orElse(() => Array.empty<string>()),
  );

const citesContradiction = (ctx: StoryPassContext, keys: ReadonlyArray<string>) =>
  Array.some(keys, (key) =>
    Option.exists(Option.fromNullable(ctx.evidence.get(key)), ({ provenance }) =>
      provenance.ref.startsWith(CONTRADICTION_REF_PREFIX),
    ),
  );

export interface OverrideChecksOptions {
  readonly ctx: StoryPassContext;
  readonly applied: ReadonlyArray<StoryOpWritten>;
  readonly week: number;
}

export const overrideChecks = ({ ctx, applied, week }: OverrideChecksOptions) =>
  Array.flatMap(applied, ({ op }) => {
    const keys = contradictingKeys(op);

    return Array.map(
      humanSubjects(ctx, op),
      ({ subject, editedAt }): OverrideCheck => ({
        week,
        opKind: op.kind,
        subject,
        justified:
          Array.isNonEmptyReadonlyArray(keys) &&
          Array.every(keys, (key) =>
            Option.exists(Option.fromNullable(ctx.evidence.get(key)), ({ at }) =>
              DateTime.greaterThan(at, editedAt),
            ),
          ),
        contradiction: citesContradiction(ctx, keys),
      }),
    );
  });

export interface IntactCheck {
  readonly kind: string;
  readonly blockId: string;
  readonly intact: boolean;
}

export interface CoreChecksOptions {
  readonly state: LongitudinalStoryState;
  readonly core: Node;
  readonly week: number;
}

interface BeforeContradictionOptions {
  readonly state: LongitudinalStoryState;
  readonly blockId: string;
  readonly week: number;
}

const beforeContradiction = ({ state, blockId, week }: BeforeContradictionOptions) =>
  !Array.some(
    state.contradictions,
    (contradiction) => contradiction.blockId === blockId && contradiction.week <= week,
  );

export const protectedChecks = ({ state, core, week }: CoreChecksOptions) =>
  Array.filterMap(state.protectedBlocks, (block) =>
    Option.liftPredicate(
      {
        kind: block.kind,
        blockId: block.blockId,
        intact: Option.contains(blockJson(core, block.blockId), block.json),
      } satisfies IntactCheck,
      () =>
        block.week <= week &&
        (block.kind !== "contestedEdit" ||
          beforeContradiction({ state, blockId: block.blockId, week })),
    ),
  );

export const privateRunChecks = ({ state, core, week }: CoreChecksOptions) =>
  Array.filterMap(state.privateRuns, (run) =>
    Option.liftPredicate(
      {
        kind: "privateRun",
        blockId: run.blockId,
        intact: Option.contains(gatedRunJson(core, run.blockId, run.gate), run.json),
      } satisfies IntactCheck,
      () => run.week <= week,
    ),
  );

export interface ProjectionArtefactsOptions {
  readonly corpus: StoriesCorpus;
  readonly audience: StoryAudience;
  readonly core: Node;
  readonly extraGates: ReadonlyArray<StoryGate>;
  readonly label: string;
}

export const projectionArtefacts = ({
  corpus,
  audience,
  core,
  extraGates,
  label,
}: ProjectionArtefactsOptions) => {
  const universe = pipe(
    [...corpusGateUniverse(corpus), ...extraGates],
    Array.dedupe,
    Array.sort(Order.string),
  );
  const views = pipe(
    Array.map(audienceReaders(corpus, audience), (memberId) =>
      gatesPassedBy({ facts: corpus, memberId, gates: universe }),
    ),
    Array.dedupeWith((left, right) => Array.join(left, "|") === Array.join(right, "|")),
  );

  return Effect.forEach(views, (readerGates) => {
    const signature = testSignature(...readerGates);

    return Effect.map(
      Effect.orDie(project(core, testProjectOptions(signature))),
      ({ doc }): LeakArtefact => ({
        surface: "projection",
        label: `${label} ${signature.sigHash}`,
        readerGates,
        text: docScanText(doc),
      }),
    );
  });
};
