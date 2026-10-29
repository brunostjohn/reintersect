import type { StoryGate } from "@reintersect/effect/schema";
import { coversGate } from "@reintersect/background-jobs/stories/access";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { StoryAudience, StoryGateSchema } from "@reintersect/effect/schema";
import { StoryPassageAnchorSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Effect, Option, Schema } from "effect";
import { DbError } from "#errors/index";

const COVERAGE_CONCURRENCY = 4;

const ANCHORED_ROW_SELECT = { id: true, gateKey: true, anchor: true } as const;

export interface NarrowAnchoredRowsOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly blockIds: ReadonlyArray<string>;
  readonly gate: StoryGate;
}

interface AnchoredRow {
  readonly id: string;
  readonly gateKey: string;
  readonly anchor: unknown;
}

const anchoredIn = (blockIds: ReadonlyArray<string>) => (row: AnchoredRow) =>
  Option.exists(Schema.decodeUnknownOption(StoryPassageAnchorSchema)(row.anchor), ({ blockId }) =>
    Array.contains(blockIds, blockId),
  );

const idsOf = (rows: ReadonlyArray<AnchoredRow>) => Array.map(rows, ({ id }) => id);

export const narrowAnchoredRows = Effect.fn("collab.auth.narrowAnchoredRows")(
  function* ({ organizationId, storyId, blockIds, gate }: NarrowAnchoredRowsOptions) {
    const db = yield* PrismaService;

    const touched = anchoredIn(blockIds);
    const anchored = { storyId, anchor: { not: Prisma.DbNull } };
    const reactions = Array.filter(
      yield* db.storyReaction.findMany({ where: anchored, select: ANCHORED_ROW_SELECT }),
      touched,
    );
    const runs = Array.filter(
      yield* db.storyAgentRun.findMany({ where: anchored, select: ANCHORED_ROW_SELECT }),
      touched,
    );
    const pending = (rows: ReadonlyArray<AnchoredRow>) =>
      Array.filter(rows, ({ gateKey }) => gateKey !== gate);

    const heldKeys = Array.dedupe(
      Array.map([...pending(reactions), ...pending(runs)], ({ gateKey }) => gateKey),
    );
    const coveredKeys = yield* Effect.filter(
      heldKeys,
      (gateKey) =>
        coversGate({
          organizationId,
          audience: StoryAudience.Gated({ gate }),
          gate: Schema.decodeUnknownOption(StoryGateSchema)(gateKey),
        }),
      { concurrency: COVERAGE_CONCURRENCY },
    );
    const covered = ({ gateKey }: AnchoredRow) => Array.contains(coveredKeys, gateKey);
    const [unsafeReactions, safeReactions] = Array.partition(pending(reactions), covered);
    const [unsafeRuns, safeRuns] = Array.partition(pending(runs), covered);

    yield* Effect.annotateCurrentSpan({
      storyId,
      "story.gate.reactions_regated": safeReactions.length,
      "story.gate.reactions_deleted": unsafeReactions.length,
      "story.gate.runs_regated": safeRuns.length,
      "story.gate.run_anchors_cleared": unsafeRuns.length,
    });

    if (heldKeys.length === 0) return;

    yield* db.$transaction(
      Effect.all([
        db.storyReaction.updateMany({
          where: { id: { in: idsOf(safeReactions) } },
          data: gateColumns(gate),
        }),
        db.storyReaction.deleteMany({ where: { id: { in: idsOf(unsafeReactions) } } }),
        db.storyAgentRun.updateMany({
          where: { id: { in: idsOf(safeRuns) } },
          data: gateColumns(gate),
        }),
        db.storyAgentRun.updateMany({
          where: { id: { in: idsOf(unsafeRuns) } },
          data: { anchor: Prisma.DbNull },
        }),
      ]),
    );
  },
  (effect) =>
    effect.pipe(
      Effect.mapError(() => new DbError({ message: "Failed to narrow story passage anchors" })),
    ),
);
