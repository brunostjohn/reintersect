import type { StoryAssignedRule } from "@reintersect/database/generatedClient";
import type { StoryMomentKind } from "@reintersect/effect/schema";
import type { CascadeUnit } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect } from "effect";

export interface RefreshSourceActivityOptions {
  readonly organizationId: string;
  readonly units: ReadonlyArray<CascadeUnit>;
}

export const refreshSourceActivity = Effect.fn("stories.assign.refreshActivity")(function* ({
  organizationId,
  units,
}: RefreshSourceActivityOptions) {
  const db = yield* PrismaService;

  const activity = Array.map(
    Array.dedupeWith(units, (left, right) => left.unitKey === right.unitKey),
    ({ unitKey, lastActivityAt }) => ({ sourceKey: unitKey, lastActivityAt }),
  );

  if (!Array.isNonEmptyReadonlyArray(activity)) return 0;

  return yield* db.$executeRaw(Prisma.sql`
    UPDATE "StorySource" AS source
    SET "lastActivityAt" = input."lastActivityAt", "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(activity)}::jsonb)
      AS input("sourceKey" text, "lastActivityAt" timestamp(3))
    WHERE source."organizationId" = ${organizationId}
      AND source."sourceKey" = input."sourceKey"
      AND source."state" = 'active'
  `);
});

export interface RevivedSource {
  readonly id: string;
  readonly rule: StoryAssignedRule;
  readonly score: number | null;
  readonly lastActivityAt: Date | null;
}

export interface ReviveSourcesOptions {
  readonly sources: ReadonlyArray<RevivedSource>;
  readonly changedAt: Date;
}

export const reviveSources = Effect.fn("stories.assign.reviveSources")(function* ({
  sources,
  changedAt,
}: ReviveSourcesOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(sources)) return 0;

  return yield* db.$executeRaw(Prisma.sql`
    UPDATE "StorySource" AS source
    SET
      "state" = 'active',
      "stateChangedAt" = ${changedAt.toISOString()}::timestamp(3),
      "stateChangedByMemberId" = NULL,
      "assignedRule" = CASE
        WHEN source."assignedBy" = 'machine' THEN input."rule"::"StoryAssignedRule"
        ELSE source."assignedRule"
      END,
      "score" = CASE WHEN source."assignedBy" = 'machine' THEN input."score" ELSE source."score" END,
      "lastActivityAt" = COALESCE(input."lastActivityAt", source."lastActivityAt"),
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(sources)}::jsonb) AS input(
      "id" text, "rule" text, "score" double precision, "lastActivityAt" timestamp(3)
    )
    WHERE source."id" = input."id" AND source."state" = 'gone'
  `);
});

export interface SourceMomentWrite {
  readonly id: string;
  readonly momentKind: StoryMomentKind | null;
  readonly momentTitle: string | null;
  readonly occurredAt: Date;
  readonly lastActivityAt: Date | null;
}

export const writeSourceMoments = Effect.fn("stories.assign.writeMoments")(function* (
  moments: ReadonlyArray<SourceMomentWrite>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(moments)) return 0;

  return yield* db.$executeRaw(Prisma.sql`
    UPDATE "StorySource" AS source
    SET
      "momentKind" = input."momentKind"::"StoryMomentKind",
      "momentTitle" = input."momentTitle",
      "occurredAt" = input."occurredAt",
      "lastActivityAt" = COALESCE(input."lastActivityAt", source."lastActivityAt"),
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(moments)}::jsonb) AS input(
      "id" text, "momentKind" text, "momentTitle" text, "occurredAt" timestamp(3),
      "lastActivityAt" timestamp(3)
    )
    WHERE source."id" = input."id"
  `);
});
