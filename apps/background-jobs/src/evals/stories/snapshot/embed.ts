import type { LoadedStoryUnit } from "#stories/units/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { storyEmbeddingModel } from "#stories/config";
import { embedUnits } from "#stories/themes/embed";

const MissingRowsSchema = Schema.Array(Schema.Struct({ sourceKey: Schema.String }));

export const embedSnapshotUnits = Effect.fn("evals.stories.snapshot.embed")(function* (
  organizationId: string,
  units: ReadonlyArray<LoadedStoryUnit>,
) {
  const db = yield* PrismaService;
  const model = yield* storyEmbeddingModel;

  const rows = yield* db
    .$queryRaw(Prisma.sql`
      SELECT unit."sourceKey"
      FROM "StoryUnit" AS unit
      WHERE unit."organizationId" = ${organizationId}
        AND unit."eligible"
        AND (cardinality(unit."embedding") = 0 OR unit."embeddingModel" IS DISTINCT FROM ${model})
    `)
    .pipe(Effect.flatMap((raw) => Schema.decodeUnknown(MissingRowsSchema)(raw).pipe(Effect.orDie)));

  return yield* embedUnits({
    units: Array.map(rows, ({ sourceKey }) => ({
      sourceKey,
      eligible: true,
      needsEmbedding: true,
    })),
    texts: units,
  });
});
