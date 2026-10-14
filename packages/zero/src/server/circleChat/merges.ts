import { Array, Effect, Option, Schema } from "effect";
import { ServerDbTransaction } from "#server/circleChat/dbTransaction";

const FIND_MERGE_CORRECTION_SQL = `
  SELECT
    merge."messageIds",
    merge."toPostId",
    EXISTS (
      SELECT 1
      FROM "MessagePlacementLog" AS placed
      WHERE placed."teamId" = merge."teamId"
        AND placed."chosen" = merge."toPostId"
        AND placed."outcome" = 'applied'
        AND placed."provider" <> 'person'
        AND placed."createdAt" > merge."createdAt"
    ) AS "machinePlacedSince"
  FROM "ConversationCorrection" AS merge
  WHERE merge."id" = $1
    AND merge."teamId" = $2
    AND merge."kind" = 'merge'
    AND merge."fromPostId" = $3
`;

const MergeCorrectionRowSchema = Schema.Struct({
  messageIds: Schema.Array(Schema.String),
  toPostId: Schema.String,
  machinePlacedSince: Schema.Boolean,
});

interface FindMergeCorrectionOptions {
  readonly correctionId: string;
  readonly teamId: string;
  readonly postId: string;
}

export const findMergeCorrection = Effect.fn("circleChat.findMergeCorrection")(function* ({
  correctionId,
  teamId,
  postId,
}: FindMergeCorrectionOptions) {
  const db = yield* ServerDbTransaction;

  const rows = yield* db.query(FIND_MERGE_CORRECTION_SQL, [correctionId, teamId, postId]);

  return Option.flatMap(Array.head(rows), Schema.decodeUnknownOption(MergeCorrectionRowSchema));
});
