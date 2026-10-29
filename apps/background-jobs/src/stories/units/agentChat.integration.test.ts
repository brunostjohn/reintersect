import type { AgentConversationPurpose } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, HashMap, Option } from "effect";
import { agentChatUnits } from "./agentChat.ts";
import { StoryUnitEligibility } from "./types.ts";

const ASKED_AT = new Date("2026-10-20T09:00:00.000Z");

const EARLIER = new Date("2026-10-20T08:00:00.000Z");

const LATER = new Date("2026-10-20T09:05:00.000Z");

interface SeededAnswer {
  readonly createdAt: Date;
  readonly completedAt: Date | null;
}

interface SeedChatOptions {
  readonly purpose?: AgentConversationPurpose;
  readonly prompts: ReadonlyArray<Date>;
  readonly answers: ReadonlyArray<SeededAnswer>;
}

const seedChat = Effect.fn("test.units.seedAgentChat")(function* ({
  purpose = "chat",
  prompts,
  answers,
}: SeedChatOptions) {
  const db = yield* PrismaService;

  const chatId = createId();

  yield* db.memberAgentConversation.create({
    data: { id: chatId, memberId: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID, purpose },
  });
  yield* db.memberAgentConversationUserMessage.createMany({
    data: Array.map(prompts, (createdAt) => ({
      conversationId: chatId,
      authorId: BRUNO_MEMBER_ID,
      content: textDocument("Draft the pricing FAQ for the launch"),
      createdAt,
    })),
  });
  yield* db.memberAgentConversationAssistantMessage.createMany({
    data: Array.map(answers, ({ createdAt, completedAt }) => {
      const id = createId();

      return {
        id,
        conversationId: chatId,
        message: { id, role: "assistant", parts: [] },
        completedAt,
        createdAt,
      };
    }),
  });

  return chatId;
});

describe("agentChatUnits", () => {
  it.effect(
    "counts a chat once one of its prompts got a finished answer, and any execute chat",
    () =>
      Effect.gen(function* () {
        const pending = yield* seedChat({
          prompts: [ASKED_AT],
          answers: [{ createdAt: ASKED_AT, completedAt: null }],
        });
        const sameInstant = yield* seedChat({
          prompts: [ASKED_AT],
          answers: [{ createdAt: ASKED_AT, completedAt: LATER }],
        });
        const answeredLater = yield* seedChat({
          prompts: [ASKED_AT, LATER],
          answers: [{ createdAt: LATER, completedAt: LATER }],
        });
        const agentFirst = yield* seedChat({
          prompts: [ASKED_AT],
          answers: [{ createdAt: EARLIER, completedAt: EARLIER }],
        });
        const execute = yield* seedChat({ purpose: "execute", prompts: [], answers: [] });

        const units = yield* agentChatUnits({
          organizationId: REINTERSECT_ORG_ID,
          ids: [pending, sameInstant, answeredLater, agentFirst, execute],
        });
        const eligibility = HashMap.fromIterable(
          Array.map(units, ({ draft }) => [draft.sourceId, draft.eligibility] as const),
        );
        const unanswered = Option.some(StoryUnitEligibility.Ineligible({ reason: "unanswered" }));
        const eligible = Option.some(StoryUnitEligibility.Eligible());

        expect(units).toHaveLength(5);
        expect(HashMap.get(eligibility, pending)).toStrictEqual(unanswered);
        expect(HashMap.get(eligibility, sameInstant)).toStrictEqual(eligible);
        expect(HashMap.get(eligibility, answeredLater)).toStrictEqual(eligible);
        expect(HashMap.get(eligibility, agentFirst)).toStrictEqual(unanswered);
        expect(HashMap.get(eligibility, execute)).toStrictEqual(eligible);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
