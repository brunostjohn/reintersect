import type { ReopensInput } from "@reintersect/chat-structuring/contract";
import type { ProactiveContext } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { STRUCTURING_MESSAGE_SELECT, toStructuringMessage } from "#circleChat/load/messages";
import { loadPeople } from "#circleChat/load/people";
import { ruleCheck, runModelCheck, silent, speak } from "./check.ts";
import { REOPENS_DECISION_LIMIT } from "./config.ts";
import { reopensKey } from "./limits.ts";
import {
  ReopensAnswerSchema,
  reopensPromptParts,
  STRUCTURING_REOPENS_PROMPT_VERSION,
} from "./prompts.ts";

const REOPENING = ["reopens", "contradicts"];

export interface CheckReopensOptions {
  readonly context: ProactiveContext;
  readonly messageId: string;
}

export const checkReopens = Effect.fn("circleChat.proactive.reopens")(function* ({
  context,
  messageId,
}: CheckReopensOptions) {
  const db = yield* PrismaService;

  const [row, decisions] = yield* Effect.all(
    [
      db.teamMessageBoardPostComment.findFirst({
        where: { id: messageId, teamId: context.circle.teamId, postId: context.card.postId },
        select: STRUCTURING_MESSAGE_SELECT,
      }),
      db.teamMessageBoardPostDecision.findMany({
        where: { postId: context.card.postId },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: REOPENS_DECISION_LIMIT,
        select: { id: true, titleText: true, summaryText: true, createdAt: true },
      }),
    ],
    { concurrency: 2 },
  );
  const message = Option.map(Option.fromNullable(row), toStructuringMessage);

  if (Option.isNone(message)) return ruleCheck({ messageId }, silent("missing_message"));

  const target = message.value;
  const earlier = Array.filter(
    decisions,
    ({ createdAt }) => createdAt.toISOString() < target.message.createdAt,
  );

  if (!Array.isNonEmptyReadonlyArray(earlier)) {
    return ruleCheck({ messageId }, silent("no_decision"));
  }

  const input: ReopensInput = {
    message: target.message,
    decisions: Array.map(earlier, ({ id, titleText, summaryText, createdAt }) => ({
      id,
      title: titleText,
      statement: summaryText,
      decidedAt: createdAt.toISOString(),
    })),
  };
  const people = yield* loadPeople({
    rows: [target],
    ids: [target.message.authorId, ...target.message.mentions],
  });
  const decisionIds = Array.map(earlier, ({ id }) => id);

  return yield* runModelCheck({
    context,
    task: "reopens",
    input,
    schema: ReopensAnswerSchema,
    prompt: reopensPromptParts(input, people),
    promptVersion: STRUCTURING_REOPENS_PROMPT_VERSION,
    privacy: target.message.source !== "native",
    problems: ({ decisionId }) =>
      Array.contains(decisionIds, decisionId.trim())
        ? []
        : [`decisionId ${decisionId} isn't one of the listed Decisions`],
    verdict: ({ relation, decisionId }) =>
      Array.contains(REOPENING, relation)
        ? speak({
            text: m.circle_chat_machine_proactive_reopens(),
            decisionId: Option.some(decisionId.trim()),
            relatedPostId: Option.none(),
            citations: [messageId],
            keys: [reopensKey(decisionId.trim())],
          })
        : silent("rejected"),
  });
});
