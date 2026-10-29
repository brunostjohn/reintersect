import type { StoryWriterRun } from "#stories/write/loopTypes";
import type { StoryPassContext } from "#stories/write/types";
import { PrismaService } from "@reintersect/database";
import { Array, DateTime, Effect, Option } from "effect";
import { STORY_EVIDENCE_KEY_PREFIX } from "#stories/write/evidence/rank";
import { StoryWriterOutcome } from "#stories/write/loopTypes";
import { storyRowGate } from "#stories/write/passes";
import { STORY_WRITER_PROMPT_VERSION } from "#stories/write/prompt";
import { passOwns } from "#stories/write/scope";

export const STORY_WRITER_SKIPPED_MODEL = "none";

export interface StoryPassFreshness {
  readonly evidence: number;
  readonly sources: number;
  readonly steers: number;
  readonly guidance: number;
}

export interface PassFreshnessOptions {
  readonly ctx: StoryPassContext;
  readonly since: Option.Option<DateTime.Utc>;
  readonly movedSources: number;
}

const coveredRows = (ctx: StoryPassContext, rows: ReadonlyArray<{ readonly gateKey: string }>) =>
  Array.filter(rows, ({ gateKey }) => Option.exists(storyRowGate(gateKey), ctx.covered)).length;

export const freshEvidenceCount = (ctx: StoryPassContext) =>
  Array.filter(
    Array.fromIterable(ctx.evidence.values()),
    ({ key, gate }) => key.startsWith(STORY_EVIDENCE_KEY_PREFIX) && passOwns(ctx.pass, gate),
  ).length;

export const passFreshness = Effect.fn("stories.write.passFreshness")(function* ({
  ctx,
  since,
  movedSources,
}: PassFreshnessOptions) {
  const db = yield* PrismaService;

  return yield* Effect.transposeMapOption(since, (at) =>
    Effect.gen(function* () {
      const after = { gt: DateTime.toDateUtc(at) };
      const steers = yield* db.storySteer.findMany({
        where: { storyId: ctx.storyId, createdAt: after },
        select: { gateKey: true },
      });
      const guidance = yield* db.storyGuidance.findMany({
        where: { storyId: ctx.storyId, updatedAt: after },
        select: { gateKey: true },
      });

      return {
        evidence: freshEvidenceCount(ctx),
        sources: movedSources,
        steers: coveredRows(ctx, steers),
        guidance: coveredRows(ctx, guidance),
      } satisfies StoryPassFreshness;
    }),
  );
});

export const nothingNew = ({ evidence, sources, steers, guidance }: StoryPassFreshness) =>
  evidence + sources + steers + guidance === 0;

export const skippedPassResult = (ctx: StoryPassContext): StoryWriterRun => ({
  outcome: StoryWriterOutcome.NoChange({ reason: "nothing_new" }),
  ctx,
  costUsd: null,
  latencyMs: 0,
  steps: 0,
  toolCalls: 0,
  repaired: false,
  model: STORY_WRITER_SKIPPED_MODEL,
  promptVersion: STORY_WRITER_PROMPT_VERSION,
  taskLogId: Option.none(),
});
