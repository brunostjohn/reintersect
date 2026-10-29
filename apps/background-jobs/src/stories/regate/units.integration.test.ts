import type { StoryGate } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { agentChatStoryGate, circleStoryGate } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  CIRCLE_CHAT_ID,
  EVERYONE_PRIVATE_CIRCLE_ID,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CHAT_ID,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { storyUnitOf } from "#stories/units/draft";
import {
  agentChatUnitKey,
  callUnitKey,
  conversationUnitKey,
  StoryUnitEligibility,
} from "#stories/units/types";
import { upsertStoryUnits } from "#stories/units/upsert";
import { makeCirclePrivate } from "./testFixtures.ts";
import { regateScopeUnits } from "./units.ts";

const EMBEDDING = [0.25, 0.5];

const UNIT_AT = new Date("2026-10-20T09:00:00.000Z");

const UNIT_KEY_OF = {
  conversation: conversationUnitKey,
  call: callUnitKey,
  agentChat: agentChatUnitKey,
};

interface SeedUnitOptions {
  readonly kind: keyof typeof UNIT_KEY_OF;
  readonly sourceId: string;
  readonly gate: Option.Option<StoryGate>;
}

const unitKey = ({ kind, sourceId }: SeedUnitOptions) => UNIT_KEY_OF[kind](sourceId);

const seedUnit = Effect.fn("test.regate.seedUnit")(function* (options: SeedUnitOptions) {
  const db = yield* PrismaService;

  const sourceKey = unitKey(options);

  yield* upsertStoryUnits([
    storyUnitOf({
      organizationId: REINTERSECT_ORG_ID,
      kind: options.kind,
      sourceKey,
      sourceId: options.sourceId,
      gate: options.gate,
      eligibility: StoryUnitEligibility.Eligible(),
      text: `Unit ${options.sourceId}`,
      startedAt: UNIT_AT,
      lastActivityAt: UNIT_AT,
      participantIds: [],
      entityKeys: [],
      resourceKeys: [],
    }).draft,
  ]);
  yield* db.storyUnit.update({
    where: { organizationId_sourceKey: { organizationId: REINTERSECT_ORG_ID, sourceKey } },
    data: { embedding: EMBEDDING, embeddingModel: "openai/text-embedding-3-small" },
  });

  return sourceKey;
});

const seedCall = Effect.fn("test.regate.seedCall")(function* (teamId: string) {
  const db = yield* PrismaService;

  const id = createId();
  const postId = yield* seedConversation(teamId);

  yield* db.call.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId,
      createdById: BRUNO_MEMBER_ID,
      shareToken: `${id}-share`,
      roomName: `call_${id}`,
    },
  });

  return id;
});

const unitOf = (sourceKey: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyUnit.findUniqueOrThrow({
      where: { organizationId_sourceKey: { organizationId: REINTERSECT_ORG_ID, sourceKey } },
      select: { gateKey: true, roomKey: true, embedding: true, textHash: true },
    }),
  );

describe("regateScopeUnits", () => {
  it.effect(
    "moves every unit of a circle that went private into the circle's gate and room",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const postId = yield* seedConversation(PUBLIC_CIRCLE_ID);
        const callId = yield* seedCall(PUBLIC_CIRCLE_ID);
        const otherPostId = yield* seedConversation(EVERYONE_PRIVATE_CIRCLE_ID);
        const conversation = yield* seedUnit({
          kind: "conversation",
          sourceId: postId,
          gate: Option.none(),
        });
        const call = yield* seedUnit({ kind: "call", sourceId: callId, gate: Option.none() });
        const chat = yield* seedUnit({
          kind: "agentChat",
          sourceId: PUBLIC_CHAT_ID,
          gate: Option.none(),
        });
        const other = yield* seedUnit({
          kind: "conversation",
          sourceId: otherPostId,
          gate: Option.none(),
        });
        const conversationBefore = yield* unitOf(conversation);

        yield* makeCirclePrivate(PUBLIC_CIRCLE_ID);

        const changed = yield* regateScopeUnits({
          organizationId: REINTERSECT_ORG_ID,
          scope: { _tag: "circle", teamId: PUBLIC_CIRCLE_ID },
        });
        const circleGate = circleStoryGate(PUBLIC_CIRCLE_ID);
        const moved = { gateKey: circleGate, roomKey: circleGate, embedding: EMBEDDING };

        expect(changed).toBe(3);
        expect(yield* unitOf(conversation)).toStrictEqual({
          ...moved,
          textHash: conversationBefore.textHash,
        });
        expect(yield* unitOf(call)).toMatchObject(moved);
        expect(yield* unitOf(chat)).toMatchObject(moved);
        expect(yield* unitOf(other)).toMatchObject({ gateKey: "story", roomKey: "workspace" });

        const again = yield* regateScopeUnits({
          organizationId: REINTERSECT_ORG_ID,
          scope: { _tag: "circle", teamId: PUBLIC_CIRCLE_ID },
        });

        expect(again).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "moves an agent chat that lost its last circle share into the chat itself",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;

        const chat = yield* seedUnit({
          kind: "agentChat",
          sourceId: CIRCLE_CHAT_ID,
          gate: Option.some(circleStoryGate(PRIVATE_CIRCLE_ID)),
        });

        yield* db.sharedCircleToMemberAgentConversation.deleteMany({
          where: { conversationId: CIRCLE_CHAT_ID },
        });

        const changed = yield* regateScopeUnits({
          organizationId: REINTERSECT_ORG_ID,
          scope: { _tag: "agentChat", agentConversationId: CIRCLE_CHAT_ID },
        });
        const chatGate = agentChatStoryGate(CIRCLE_CHAT_ID);

        expect(changed).toBe(1);
        expect(yield* unitOf(chat)).toMatchObject({
          gateKey: chatGate,
          roomKey: chatGate,
          embedding: EMBEDDING,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "changes nothing for a story scope",
    () =>
      Effect.gen(function* () {
        expect(
          yield* regateScopeUnits({
            organizationId: REINTERSECT_ORG_ID,
            scope: { _tag: "story", storyId: "story-units-none" },
          }),
        ).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
