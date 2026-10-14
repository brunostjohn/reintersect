import type { DmAgentContext } from "./context.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { FAILED_REPLY } from "#circleAgent/copy";
import { pairFromMembers } from "#dmExtras/pair";
import { dmPlanServices } from "#testFixtures/dmAgentPlan";
import { carryOutDmPlan } from "./carryOut.ts";

const TEST_TIMEOUT = { timeout: 60_000 };

const SOURCE_MESSAGE_ID = "dm-reaction-source";

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const CONTEXT = {
  pair: pairFromMembers(BRUNO_MEMBER_ID, FABIA_MEMBER_ID, REINTERSECT_ORG_ID),
  mentioner: { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, name: "Bruno", timeZone: null },
  partner: { memberId: FABIA_MEMBER_ID, userId: "unused", name: "Fabia", timeZone: null },
  subject: BRUNO,
  room: { usableEmoji: [], roster: [], askerMemberId: "" },
} as unknown as DmAgentContext;

const TestDbLayer = createAllDbsLayer({ seed: true });

const seedSourceMessage = Effect.flatMap(PrismaService, (db) =>
  db.memberChatMessage.create({
    data: {
      id: SOURCE_MESSAGE_ID,
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId: FABIA_MEMBER_ID,
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "@Reintersect thanks, got it" }] },
        ],
      },
    },
  }),
);

const turnFor = (sourceMessageId: string) => ({
  id: "dm-reaction-turn",
  agentMessageId: createId(),
  runConversationId: "unused",
  sourceMessageId,
});

const reactions = Effect.flatMap(PrismaService, (db) =>
  db.dmAgentReaction.findMany({
    select: { id: true, messageId: true, actorId: true, emoji: true },
  }),
);

describe("carryOutDmPlan for a reaction", () => {
  it.effect(
    "puts Reintersect's reaction on the message that asked and posts nothing",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const turn = turnFor(SOURCE_MESSAGE_ID);
        const carryOut = carryOutDmPlan({
          plan: { kind: "react", key: "👍" },
          turn,
          context: CONTEXT,
          actions: [],
        }).pipe(Effect.provide(dmPlanServices()));

        yield* seedSourceMessage;

        const answer = yield* carryOut;
        const retried = yield* carryOut;

        expect(answer).toStrictEqual({ outcome: "reaction", content: Option.none() });
        expect(retried).toStrictEqual({ outcome: "reaction", content: Option.none() });
        expect(yield* reactions).toStrictEqual([
          {
            id: turn.agentMessageId,
            messageId: SOURCE_MESSAGE_ID,
            actorId: CIRCLE_AGENT_ACTOR_ID,
            emoji: "👍",
          },
        ]);
        expect(
          yield* db.memberChatMessage.count({
            where: { fromMemberId: BRUNO_MEMBER_ID, toMemberId: FABIA_MEMBER_ID, kind: "agent" },
          }),
        ).toBe(0);
      }).pipe(Effect.provide(TestDbLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "says it could not answer when the reaction cannot be added",
    () =>
      Effect.gen(function* () {
        const answer = yield* carryOutDmPlan({
          plan: { kind: "react", key: "👍" },
          turn: turnFor("dm-reaction-missing"),
          context: CONTEXT,
          actions: [],
        }).pipe(Effect.provide(dmPlanServices()));

        expect(answer.outcome).toBe("failed");
        expect(JSON.stringify(Option.getOrNull(answer.content))).toContain(FAILED_REPLY);
        expect(yield* reactions).toStrictEqual([]);
      }).pipe(Effect.provide(TestDbLayer)),
    TEST_TIMEOUT,
  );
});
