import type { StoryEvidenceRef } from "#stories/jobs/types";
import type { LooseMessagesOptions, RegateRefGroup } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { circleStoryGate } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Schema } from "effect";
import { loadUngatedCircleIds } from "#stories/access/gateOf";

const IdRowsSchema = Schema.Array(Schema.Struct({ id: Schema.String }));

const MESSAGE_CITATION_KINDS = ["message", "reply", "chatMessage"];

export const looseMessagesSourceKey = (teamId: string) => `circleMessages:${teamId}`;

interface EvidenceIdsOptions {
  readonly from: string;
  readonly column: string;
  readonly organizationId: string;
}

const evidenceIds = ({ from, column, organizationId }: EvidenceIdsOptions) => Prisma.sql`
  SELECT ref.value->>'id' AS "id"
  FROM ${Prisma.raw(from)}
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(${Prisma.raw(column)}) = 'array'
      THEN ${Prisma.raw(column)} ELSE '[]'::jsonb END
  ) AS ref(value)
  WHERE story."organizationId" = ${organizationId}
    AND ref.value->>'kind' = ANY(${MESSAGE_CITATION_KINDS}::text[])
`;

export const looseMessageGroups = Effect.fn("stories.regate.looseMessages")(function* ({
  organizationId,
  teamId,
}: LooseMessagesOptions) {
  const db = yield* PrismaService;

  const ungated = yield* loadUngatedCircleIds({ organizationId, teamIds: [teamId] });

  if (HashSet.has(ungated, teamId)) return Array.empty<RegateRefGroup>();

  const rows = yield* db
    .$queryRaw(Prisma.sql`
      WITH referenced AS (
        SELECT citation."refId" AS "id"
        FROM "StoryCitation" AS citation
        WHERE citation."organizationId" = ${organizationId} AND citation."refKind" = 'chatMessage'
        UNION
        ${evidenceIds({
          from: `"StoryRevisionOp" AS op JOIN "Story" AS story ON story."id" = op."storyId"`,
          column: 'op."evidence"',
          organizationId,
        })}
        UNION
        ${evidenceIds({
          from: `"StoryPhaseChange" AS moved JOIN "Story" AS story ON story."id" = moved."storyId"`,
          column: 'moved."evidence"',
          organizationId,
        })}
        UNION
        ${evidenceIds({
          from: `"Story" AS story`,
          column: 'story."whereStandsSources"',
          organizationId,
        })}
        UNION
        SELECT provenance."replyId"
        FROM "AgentMemoryProvenance" AS provenance
        JOIN "StoryMemoryFact" AS fact ON fact."memoryId" = provenance."memoryId"
        JOIN "Story" AS story ON story."id" = fact."storyId"
        WHERE story."organizationId" = ${organizationId} AND provenance."replyId" IS NOT NULL
      )
      SELECT DISTINCT message."id"
      FROM referenced
      JOIN "TeamMessageBoardPostComment" AS message ON message."id" = referenced."id"
      WHERE message."teamId" = ${teamId} AND message."postId" IS NULL
      ORDER BY message."id"
    `)
    .pipe(Effect.flatMap((raw) => Schema.decodeUnknown(IdRowsSchema)(raw).pipe(Effect.orDie)));

  yield* Effect.annotateCurrentSpan("stories.regate.loose_messages", rows.length);

  if (!Array.isNonEmptyReadonlyArray(rows)) return Array.empty<RegateRefGroup>();

  const gate = circleStoryGate(teamId);

  return [
    {
      sourceKey: looseMessagesSourceKey(teamId),
      gate,
      target: gate,
      refs: Array.map(rows, ({ id }): StoryEvidenceRef => ({ kind: "chatMessage", id })),
    } satisfies RegateRefGroup,
  ];
});
