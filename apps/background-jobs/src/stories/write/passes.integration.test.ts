import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { agentChatSourceKey, agentChatStoryGate } from "@reintersect/effect/schema";
import { paragraph, privateSection, storyDocJson, text } from "@reintersect/story-doc/testing";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Order } from "effect";
import { ACCESS_TEST_TIMEOUT, seedAccessWorld } from "#stories/access/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import { runRegate } from "#stories/regate/run";
import { seedRegateStory } from "#stories/regate/testFixtures";
import { loadStoryPasses } from "#stories/write/passes";
import { StoryPass } from "#stories/write/types";

const PassesTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), StorySchedulingTestLayer);

const STORY_ID = "story-reader-sets";

const seedChat = Effect.fn("test.passes.seedChat")(function* (answerId: string) {
  const db = yield* PrismaService;

  const chat = yield* db.memberAgentConversation.create({
    data: { memberId: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID },
  });
  const answer = yield* db.memberAgentConversationAssistantMessage.create({
    data: { conversationId: chat.id, message: { id: answerId, role: "assistant", parts: [] } },
  });

  return { chatId: chat.id, answerId: answer.id, gate: agentChatStoryGate(chat.id) };
});

const privatePasses = (passes: ReadonlyArray<StoryPass>) =>
  Array.sort(
    Array.filterMap(passes, (pass) =>
      pass._tag === "Readers" ? Option.some(Array.join(pass.gates, "+")) : Option.none(),
    ),
    Order.string,
  );

describe("reader-set passes", () => {
  it.effect(
    "writes a member's private chats in one pass, and splits a chat out once it's shared without touching either section",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const memory = yield* makeStoryCollabClientMemory;

        yield* seedAccessWorld;

        const first = yield* seedChat("reader-set-answer-1");
        const second = yield* seedChat("reader-set-answer-2");
        const [lower, higher] = Array.sort([first.gate, second.gate], Order.string);

        yield* seedRegateStory({
          storyId: STORY_ID,
          sources: [
            {
              kind: "agentChat",
              sourceKey: agentChatSourceKey(first.chatId),
              entityId: first.chatId,
              gate: first.gate,
            },
            {
              kind: "agentChat",
              sourceKey: agentChatSourceKey(second.chatId),
              entityId: second.chatId,
              gate: second.gate,
            },
          ],
          citations: [
            ["s1p", "agentMessage", first.answerId],
            ["s2p", "agentMessage", second.answerId],
          ],
        });
        yield* memory.seed({
          storyId: STORY_ID,
          doc: storyDocJson(
            "Launch",
            paragraph("p1", text("We ship Friday.")),
            privateSection(
              { blockId: "s1", gate: first.gate },
              paragraph("s1p", text("The first chat drafted the copy.")),
            ),
            privateSection(
              { blockId: "s2", gate: second.gate },
              paragraph("s2p", text("The second chat planned the emails.")),
            ),
          ),
        });

        const grouped = yield* loadStoryPasses({
          organizationId: REINTERSECT_ORG_ID,
          storyId: STORY_ID,
        });

        yield* db.sharedMemberToMemberAgentConversation.create({
          data: { memberId: FABIA_MEMBER_ID, conversationId: first.chatId, permission: "read" },
        });

        const split = yield* loadStoryPasses({
          organizationId: REINTERSECT_ORG_ID,
          storyId: STORY_ID,
        });

        yield* runRegate({
          organizationId: REINTERSECT_ORG_ID,
          scope: { _tag: "agentChat", agentConversationId: first.chatId },
          requestKey: "reader-set-share",
        }).pipe(Effect.provide(memory.layer));

        const writes = Array.filter(yield* memory.requests, ({ _tag }) => _tag === "write");
        const sections = Option.map(yield* memory.core(STORY_ID), ({ children }) =>
          Array.filterMap(children, (child) =>
            Option.map(Option.fromNullable(child.attrs.gate), (gate) => [
              child.attrs.blockId,
              gate,
            ]),
          ),
        );

        expect(Array.head(grouped)).toEqual(Option.some(StoryPass.Audience()));
        expect(privatePasses(grouped)).toStrictEqual([`${lower}+${higher}`]);
        expect(privatePasses(split)).toStrictEqual([lower, higher]);
        expect(writes).toStrictEqual([]);
        expect(sections).toStrictEqual(
          Option.some([
            ["s1", first.gate],
            ["s2", second.gate],
          ]),
        );
      }).pipe(Effect.provide(PassesTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
