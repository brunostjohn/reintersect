import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { validParagraphContent } from "./tiptapContent";

interface SeedDecisionOptions {
  readonly postId: string;
  readonly titleText: string;
  readonly summaryText?: string;
  readonly createdAt?: Date;
}

export const seedDecision = Effect.fn("test.seedDecision")(function* ({
  postId,
  titleText,
  summaryText = titleText,
  createdAt,
}: SeedDecisionOptions) {
  const db = yield* PrismaService;
  const runId = createId();
  const decisionId = createId();

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: runId, postId, resultDecisionId: decisionId, status: "published" },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: decisionId,
      postId,
      sourceRunId: runId,
      titleText,
      document: validParagraphContent,
      summaryText,
      createdAt,
    },
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: postId },
    data: { currentDecisionId: decisionId },
  });

  return decisionId;
});
