import type { NarrowRevisionsOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Effect, Option, Schema } from "effect";
import { storyRowGate } from "#stories/write/passes";
import { citedRefs, citesAny } from "./evidenceSql.ts";
import { heldNarrowing } from "./heldGates.ts";

const RevisionRowsSchema = Schema.Array(
  Schema.Struct({ id: Schema.String, gateKey: Schema.String }),
);

const NO_REVISIONS = { narrowed: 0, cleared: 0 };

export const narrowRevisions = Effect.fn("stories.regate.revisions")(function* ({
  organizationId,
  storyIds,
  pairs,
  batch: { gate, target },
}: NarrowRevisionsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(storyIds)) return NO_REVISIONS;

  const rows = yield* db
    .$queryRaw(Prisma.sql`
      WITH ${citedRefs(pairs)}
      SELECT revision."id", revision."gateKey"
      FROM "StoryRevision" AS revision
      JOIN "Story" AS story ON story."id" = revision."storyId"
      WHERE story."organizationId" = ${organizationId}
        AND revision."storyId" = ANY(${storyIds}::text[])
        AND EXISTS (
          SELECT 1
          FROM "StoryRevisionOp" AS op
          WHERE op."revisionId" = revision."id" AND ${citesAny('op."evidence"')}
        )
    `)
    .pipe(
      Effect.flatMap((raw) => Schema.decodeUnknown(RevisionRowsSchema)(raw).pipe(Effect.orDie)),
    );
  const revisions = Array.map(rows, ({ id, gateKey }) => ({
    id,
    held: Option.getOrNull(storyRowGate(gateKey)),
  }));

  const decide = yield* heldNarrowing({
    organizationId,
    gate,
    target,
    helds: Array.map(revisions, ({ held }) => held),
  });

  const narrowed = Array.filter(revisions, ({ held }) => decide(held) === "narrow");
  const cleared = Array.filter(revisions, ({ held }) => decide(held) === "inexpressible");
  const idsOf = (picked: ReadonlyArray<{ readonly id: string }>) =>
    Array.map(picked, ({ id }) => id);

  yield* db.storyRevision
    .updateMany({ where: { id: { in: idsOf(narrowed) } }, data: gateColumns(gate) })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(narrowed)));
  yield* db.storyRevision
    .updateMany({ where: { id: { in: idsOf(cleared) } }, data: { summary: "" } })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(cleared)));

  return { narrowed: narrowed.length, cleared: cleared.length };
});
