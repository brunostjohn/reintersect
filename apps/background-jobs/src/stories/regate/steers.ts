import type { NarrowSteersOptions, SteersOnBlocksOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { memberStoryGate } from "@reintersect/effect/schema";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Effect, HashSet, Option, Record } from "effect";
import { whenAny } from "#stories/assign/rows";
import { storyRowGate } from "#stories/write/passes";
import { coveredStories, storyTargetKey } from "./audience.ts";
import { STORY_REGATE_REF_CHUNK } from "./contract.ts";
import { heldNarrowing } from "./heldGates.ts";

export const STORY_GUIDANCE_REGATE_REASON = "source_narrowed";

const NO_STEERING = { steersNarrowed: 0, guidanceNarrowed: 0, guidanceRetired: 0 };

const idsOf = (rows: ReadonlyArray<{ readonly id: string }>) => Array.map(rows, ({ id }) => id);

export const steersOnBlocks = Effect.fn("stories.regate.steersOnBlocks")(function* ({
  organizationId,
  blocks,
}: SteersOnBlocksOptions) {
  const db = yield* PrismaService;

  const found = yield* Effect.forEach(Array.chunksOf(blocks, STORY_REGATE_REF_CHUNK), (chunk) =>
    db.storySteer.findMany({
      where: {
        organizationId,
        OR: Array.map(chunk, ({ storyId, blockId }) => ({ storyId, blockId })),
      },
      select: { id: true, storyId: true, gateKey: true, memberId: true },
    }),
  );

  return Array.flatten(found);
});

export const narrowSteers = Effect.fn("stories.regate.steers")(function* ({
  organizationId,
  batch: { gate, target },
  steers,
}: NarrowSteersOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(steers)) return NO_STEERING;

  const covered = yield* coveredStories({
    organizationId,
    storyIds: Array.dedupe(Array.map(steers, ({ storyId }) => storyId)),
    targets: [target],
  });
  const open = Array.filter(
    steers,
    ({ storyId }) => !HashSet.has(covered, storyTargetKey(storyId, target)),
  );
  const guidance = yield* whenAny(
    open,
    db.storyGuidance.findMany({
      where: {
        organizationId,
        storyId: { in: Array.dedupe(Array.map(open, ({ storyId }) => storyId)) },
        steerIds: { hasSome: idsOf(open) },
      },
      select: { id: true, gateKey: true, authorKind: true, authorMemberId: true },
    }),
  );
  const steerRows = Array.map(open, (steer) => ({
    ...steer,
    held: Option.getOrNull(storyRowGate(steer.gateKey)),
  }));
  const guidanceRows = Array.map(guidance, (line) => ({
    ...line,
    held: Option.getOrNull(storyRowGate(line.gateKey)),
  }));
  const decide = yield* heldNarrowing({
    organizationId,
    gate,
    target,
    helds: Array.map([...steerRows, ...guidanceRows], ({ held }) => held),
  });

  const narrowedSteers = Array.filter(steerRows, ({ held }) => decide(held) === "narrow");
  const strandedByAuthor = Record.toEntries(
    Array.groupBy(
      Array.filterMap(steerRows, (steer) =>
        Option.filter(
          Option.map(Option.fromNullable(steer.memberId), (memberId) => ({ ...steer, memberId })),
          ({ held }) => decide(held) === "inexpressible",
        ),
      ),
      ({ memberId }) => memberId,
    ),
  );
  const narrowedLines = Array.filter(guidanceRows, ({ held }) => decide(held) === "narrow");
  const strandedLines = Array.filter(guidanceRows, ({ held }) => decide(held) === "inexpressible");
  const personLines = Array.filterMap(strandedLines, ({ id, authorKind, authorMemberId }) =>
    Option.map(
      Option.filter(Option.fromNullable(authorMemberId), () => authorKind === "person"),
      (memberId) => ({ id, memberId }),
    ),
  );
  const personLineIds = HashSet.fromIterable(idsOf(personLines));
  const agentLines = Array.filter(strandedLines, ({ id }) => !HashSet.has(personLineIds, id));

  yield* db.storySteer
    .updateMany({ where: { id: { in: idsOf(narrowedSteers) } }, data: { gateKey: gate } })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(narrowedSteers)));
  yield* Effect.forEach(
    strandedByAuthor,
    ([memberId, rows]) =>
      db.storySteer.updateMany({
        where: { id: { in: idsOf(rows) } },
        data: { gateKey: memberStoryGate(memberId) },
      }),
    { discard: true },
  );
  yield* db.storyGuidance
    .updateMany({ where: { id: { in: idsOf(narrowedLines) } }, data: gateColumns(gate) })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(narrowedLines)));
  yield* Effect.forEach(
    personLines,
    ({ id, memberId }) =>
      db.storyGuidance.update({ where: { id }, data: gateColumns(memberStoryGate(memberId)) }),
    { discard: true },
  );
  yield* db.storyGuidance
    .updateMany({
      where: { id: { in: idsOf(agentLines) }, status: "active" },
      data: { status: "retired", retiredReason: STORY_GUIDANCE_REGATE_REASON },
    })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(agentLines)));

  return {
    steersNarrowed:
      narrowedSteers.length +
      Array.reduce(strandedByAuthor, 0, (sum, [, rows]) => sum + rows.length),
    guidanceNarrowed: narrowedLines.length + personLines.length,
    guidanceRetired: agentLines.length,
  };
});
