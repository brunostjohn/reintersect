import type { StoryGate } from "@reintersect/effect/schema";
import type { DistillSteer, DistillStory, GuidancePlan, GuidanceWritten } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, DateTime, Effect, HashSet, Option, Schema } from "effect";
import { whenAny } from "#stories/assign/rows";
import { StoryDistillConflictError } from "./errors.ts";

export interface WriteGuidancePlanOptions {
  readonly story: DistillStory;
  readonly gate: StoryGate | null;
  readonly plan: GuidancePlan;
  readonly steers: ReadonlyArray<DistillSteer>;
}

const ChangedGuidanceSchema = Schema.Array(Schema.Struct({ id: Schema.String }));

interface GuidanceRef {
  readonly id: string;
}

const assertedColumn = (assertedAt: Option.Option<DateTime.Utc>) =>
  Option.getOrNull(Option.map(assertedAt, DateTime.toDateUtc));

const inPlanOrder = (planned: ReadonlyArray<GuidanceRef>, changed: ReadonlyArray<GuidanceRef>) => {
  const changedIds = HashSet.fromIterable(Array.map(changed, ({ id }) => id));

  return Array.filterMap(planned, ({ id }) =>
    Option.liftPredicate(id, () => HashSet.has(changedIds, id)),
  );
};

export const writeGuidancePlan = Effect.fn("stories.distill.writeGuidance")(function* ({
  story,
  gate,
  plan,
  steers,
}: WriteGuidancePlanOptions) {
  const db = yield* PrismaService;

  const { organizationId, storyId } = story;
  const columns = gateColumns(gate);
  const added = Array.map(plan.adds, (add) => ({ ...add, id: createId() }));
  const linksOf = (steerId: string) =>
    Array.dedupe([
      ...Array.filterMap(added, ({ id, steerIds }) =>
        Option.liftPredicate(id, () => Array.contains(steerIds, steerId)),
      ),
      ...Array.filterMap(plan.updates, ({ id, steerIds }) =>
        Option.liftPredicate(id, () => Array.contains(steerIds, steerId)),
      ),
    ]);
  const links = Array.map(steers, ({ id }) => ({ id, guidanceIds: linksOf(id) }));
  const updates = Array.map(
    Array.dedupeWith(plan.updates, (left, right) => left.id === right.id),
    (update) => ({
      id: update.id,
      text: update.text,
      steerIds: update.steerIds,
      assertedAt: assertedColumn(update.assertedAt),
      expectedUpdatedAt: update.expectedUpdatedAt,
    }),
  );
  const retires = Array.map(
    Array.dedupeWith(plan.retires, (left, right) => left.id === right.id),
    ({ id, reason, expectedUpdatedAt }) => ({ id, reason, expectedUpdatedAt }),
  );

  return yield* db.$transaction(
    Effect.gen(function* () {
      const marked = yield* db.$executeRaw(Prisma.sql`
        UPDATE "StorySteer" AS steer
        SET
          "distilledAt" = (now() AT TIME ZONE 'UTC'),
          "guidanceIds" = ARRAY(SELECT jsonb_array_elements_text(input."guidanceIds"))
        FROM jsonb_to_recordset(${JSON.stringify(links)}::jsonb)
          AS input("id" text, "guidanceIds" jsonb)
        WHERE steer."id" = input."id"
          AND steer."storyId" = ${storyId}
          AND steer."gateKey" = ${columns.gateKey}
          AND steer."distilledAt" IS NULL
      `);

      if (marked !== steers.length) {
        return yield* new StoryDistillConflictError({ storyId, gateKey: columns.gateKey });
      }

      yield* Effect.when(
        db.storyGuidance.createMany({
          data: Array.map(added, (add) => ({
            ...columns,
            id: add.id,
            storyId,
            organizationId,
            kind: add.kind,
            text: add.text,
            authorKind: "agent" as const,
            authorMemberId: null,
            steerIds: [...add.steerIds],
            assertedAt: assertedColumn(add.assertedAt),
            status: "active" as const,
          })),
        }),
        () => Array.isNonEmptyReadonlyArray(added),
      );

      const updated = yield* whenAny(
        updates,
        db
          .$queryRaw(Prisma.sql`
          UPDATE "StoryGuidance" AS guidance
          SET
            "text" = input."text",
            "steerIds" = ARRAY(SELECT jsonb_array_elements_text(input."steerIds")),
            "assertedAt" = input."assertedAt",
            "updatedAt" = (now() AT TIME ZONE 'UTC')
          FROM jsonb_to_recordset(${JSON.stringify(updates)}::jsonb) AS input(
            "id" text, "text" text, "steerIds" jsonb, "assertedAt" timestamp(3),
            "expectedUpdatedAt" timestamp(3)
          )
          WHERE guidance."id" = input."id"
            AND guidance."storyId" = ${storyId}
            AND guidance."authorKind" = 'agent'
            AND guidance."status" = 'active'
            AND guidance."updatedAt" = input."expectedUpdatedAt"
          RETURNING guidance."id"
        `)
          .pipe(
            Effect.flatMap((rows) =>
              Schema.decodeUnknown(ChangedGuidanceSchema)(rows).pipe(Effect.orDie),
            ),
          ),
      );
      const retired = yield* whenAny(
        retires,
        db
          .$queryRaw(Prisma.sql`
          UPDATE "StoryGuidance" AS guidance
          SET
            "status" = 'retired',
            "retiredReason" = input."reason",
            "updatedAt" = (now() AT TIME ZONE 'UTC')
          FROM jsonb_to_recordset(${JSON.stringify(retires)}::jsonb) AS input(
            "id" text, "reason" text, "expectedUpdatedAt" timestamp(3)
          )
          WHERE guidance."id" = input."id"
            AND guidance."storyId" = ${storyId}
            AND guidance."authorKind" = 'agent'
            AND guidance."status" = 'active'
            AND guidance."updatedAt" = input."expectedUpdatedAt"
          RETURNING guidance."id"
        `)
          .pipe(
            Effect.flatMap((rows) =>
              Schema.decodeUnknown(ChangedGuidanceSchema)(rows).pipe(Effect.orDie),
            ),
          ),
      );

      return {
        added: added.length,
        updatedIds: inPlanOrder(updates, updated),
        retiredIds: inPlanOrder(retires, retired),
        steersDistilled: marked,
      } satisfies GuidanceWritten;
    }),
  );
});
