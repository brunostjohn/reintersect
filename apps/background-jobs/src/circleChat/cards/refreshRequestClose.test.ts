import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { BRUNO_CTX, FABIA_CTX } from "@reintersect/zero/test";
import { Effect, TestClock } from "effect";
import { runCardRefresh } from "#circleChat/cards/refresh";
import { cardTestLayer, fileIntoNewConversation, sendAt } from "#circleChat/cards/testFixtures";
import {
  STRUCTURING_REQUEST_CLOSE_PROMPT_VERSION,
  STRUCTURING_STATUS_PROMPT_VERSION,
} from "#circleChat/prompts/cards";
import { MemoryFeatureGateOverride } from "#memory/flag";

const MINUTE = 60_000;

const REQUEST_CLOSE_RULE = "the conversation opened with someone asking a named person";

const answers =
  (questionId: string) =>
  (task: string, prompt: string): unknown => {
    if (task === "status") {
      return prompt.includes(REQUEST_CLOSE_RULE)
        ? {
            statusId: "waiting",
            waitingOn: [FABIA_CTX.memberId],
            waitingOnRoom: false,
            evidenceMessageIds: [questionId],
            confidence: 0.8,
            relayed: [],
          }
        : {
            statusId: "discussing",
            waitingOn: [],
            waitingOnRoom: false,
            evidenceMessageIds: [],
            confidence: 0.7,
            relayed: [],
          };
    }
    if (task === "settled") return { proposals: [] };
    if (task === "line") return { line: "The PDF option sits next to CSV", show: true };

    return { title: "Export formats" };
  };

const refreshAt = Effect.fn("test.refreshAt")(function* (postId: string, atMs: number) {
  yield* TestClock.setTime(atMs);
  const requestKey = createId();

  yield* runCardRefresh({ teamId: ALL_HANDS_TEAM_ID, postId, requestKey });

  return requestKey;
});

const statusRowOf = Effect.fn("test.statusRowOf")(function* (requestKey: string) {
  const db = yield* PrismaService;

  return yield* db.cardTaskLog.findFirstOrThrow({
    where: { requestKey, task: "status", role: "primary" },
    select: { promptVersion: true, outcome: true, input: true },
  });
});

const changesOf = Effect.fn("test.changesOf")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.conversationStatusChange.findMany({
    where: { postId },
    orderBy: { createdAt: "asc" },
    select: { fromPhase: true, toPhase: true, cause: true },
  });
});

const cardOf = Effect.fn("test.cardOf")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.conversationCard.findUniqueOrThrow({
    where: { id: postId },
    select: {
      phase: true,
      members: { where: { waitingOn: true }, select: { memberId: true } },
    },
  });
});

describe("a reply from the person a conversation waits on, through the state lane", () => {
  it.effect(
    "asks on the status prompt for an older cue, then lets the rules settle the reply when the request close answer isn't a fulfilled request",
    () => {
      const questionId = createId();

      return Effect.gen(function* () {
        const startMs = Date.now();
        const copy = yield* sendAt({
          ctx: FABIA_CTX,
          text: "the copy for the export page is up",
          createdAt: startMs,
        });
        const postId = yield* fileIntoNewConversation([copy]);

        yield* sendAt({
          ctx: BRUNO_CTX,
          id: questionId,
          text: "can you also add the PDF option?",
          createdAt: startMs + MINUTE,
          postId,
          replyToMessageId: copy,
        });

        const asked = yield* refreshAt(postId, startMs + 2 * MINUTE);

        expect(yield* statusRowOf(asked)).toMatchObject({
          promptVersion: STRUCTURING_STATUS_PROMPT_VERSION,
        });
        expect(yield* cardOf(postId)).toMatchObject({
          phase: "waiting",
          members: [{ memberId: FABIA_CTX.memberId }],
        });

        const before = (yield* changesOf(postId)).length;
        const replyId = yield* sendAt({
          ctx: FABIA_CTX,
          text: "the pdf option sits next to csv in the menu",
          createdAt: startMs + 3 * MINUTE,
          postId,
          replyToMessageId: questionId,
        });
        const replied = yield* refreshAt(postId, startMs + 4 * MINUTE);

        expect(yield* statusRowOf(replied)).toMatchObject({
          promptVersion: STRUCTURING_REQUEST_CLOSE_PROMPT_VERSION,
          outcome: "overridden",
          input: { closingReplyIds: [replyId] },
        });
        expect(yield* cardOf(postId)).toMatchObject({ phase: "discussing", members: [] });
        expect((yield* changesOf(postId)).slice(before)).toEqual([
          { fromPhase: "waiting", toPhase: "discussing", cause: "rules" },
        ]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(cardTestLayer(answers(questionId))),
      );
    },
  );
});
