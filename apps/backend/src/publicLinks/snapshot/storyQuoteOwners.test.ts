import type { QuoteSource } from "@reintersect/tiptap/isomorphic";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Array, Effect, HashMap, Option } from "effect";
import { createFileUpload } from "#__test__/fileUpload";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { minutesAfterBase } from "#connect/viewTestFixtures";
import { createPublicLinksTestLayer } from "#publicLinks/testFixtures";
import { seedChatMessage } from "./chatTestFixtures";
import { cleanNode } from "./storyClean";
import { loadStoryQuoteFacts } from "./storyQuoteFacts";

const VIDEO_QUOTE = {
  type: "quote",
  attrs: {
    source: { kind: "video", id: "video-1", timeMs: 4000, label: "0:04" },
    anchor: { exact: "Look at this", prefix: "", suffix: "" },
  },
  content: [{ type: "paragraph", content: [{ type: "text", text: "Look at this" }] }],
};

const frozenWith = (videoOwners: HashMap.HashMap<string, string>) =>
  cleanNode(VIDEO_QUOTE, {
    machine: false,
    deletable: false,
    origins: HashMap.empty(),
    facts: { quotes: HashMap.empty(), videoOwners },
  }).nodes;

const videoSource = (id: string): QuoteSource => ({ kind: "video", id, timeMs: 0, label: "0:00" });

describe("video quotes in a shared story", () => {
  it("drops a video quote whose upload has no owner a public story could cover", () => {
    expect(frozenWith(HashMap.empty())).toStrictEqual([]);
    expect(frozenWith(HashMap.make(["video-1", "agentChat:chat-1"]))).toMatchObject([
      { type: "storyQuote", attrs: { kind: "video", keys: ["file:video-1", "agentChat:chat-1"] } },
    ]);
  });

  it.scoped(
    "owns a video by its circle message or its agent chat, never a loose upload",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const messageId = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(0),
        text: "Look at this",
      });
      const chatId = createId();

      yield* db.memberAgentConversation.create({
        data: {
          id: chatId,
          memberId: BRUNO_MEMBER_ID,
          organizationId: REINTERSECT_ORG_ID,
          title: "Plan",
        },
      });

      const inMessage = yield* createFileUpload({ commentId: messageId, mimeType: "video/mp4" });
      const inChat = yield* createFileUpload({
        agentConversationId: chatId,
        mimeType: "video/mp4",
      });
      const loose = yield* createFileUpload({ mimeType: "video/mp4" });
      const facts = yield* loadStoryQuoteFacts({
        organizationId: REINTERSECT_ORG_ID,
        authors: { apollo: Option.none(), workspaceName: "Reintersect" },
        sources: Array.map([inMessage, inChat, loose], ({ id }) => videoSource(id)),
      });

      expect(HashMap.get(facts.videoOwners, inMessage.id)).toStrictEqual(
        Option.some(`chatMessage:${messageId}`),
      );
      expect(HashMap.get(facts.videoOwners, inChat.id)).toStrictEqual(
        Option.some(`agentChat:${chatId}`),
      );
      expect(HashMap.has(facts.videoOwners, loose.id)).toBe(false);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});
