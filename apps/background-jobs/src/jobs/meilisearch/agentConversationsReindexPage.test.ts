import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import {
  loadLiveAgentConversationDocumentIds,
  makeAgentConversationDocumentsPageLoader,
} from "./agentConversationsReindexPage";

const CREATED_AT = new Date("2026-09-10T08:00:00.000Z");

const CONVERSATION = {
  assistantMessages: [],
  conversationType: "reintersect",
  createdAt: CREATED_AT,
  deletedAt: null,
  id: "conversation-1",
  memberId: "member-owner",
  state: { messageCount: 0 },
  organizationId: "org-1",
  purpose: "chat",
  sharedWithCircles: [],
  sharedWithMembers: [],
  title: "Replica lag",
  updatedAt: CREATED_AT,
  userMessages: [],
};

const findConversations = vi.fn(() => Effect.succeed([CONVERSATION]));

const testLayer = Layer.mergeAll(
  Layer.succeed(PrismaService, {
    memberAgentConversation: { findMany: findConversations },
  } as never),
  PosthogTestLayer,
);

describe("makeAgentConversationDocumentsPageLoader", () => {
  it.effect("indexes agent conversations only", () =>
    Effect.gen(function* () {
      const loadPage = yield* makeAgentConversationDocumentsPageLoader();

      const page = yield* loadPage(Option.none());

      expect(page.documents).toEqual([
        expect.objectContaining({ id: "conversation-1", agentKind: "reintersect" }),
      ]);
      expect(page.nextCursor).toEqual(Option.none());
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("loadLiveAgentConversationDocumentIds", () => {
  it.effect("keeps live agent conversations and drops everything else", () =>
    Effect.gen(function* () {
      expect(
        yield* loadLiveAgentConversationDocumentIds(["conversation-1", "call-1", "gone"]),
      ).toEqual(["conversation-1"]);
      expect(findConversations).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { deletedAt: null, id: { in: ["conversation-1", "call-1", "gone"] } },
        }),
      );
    }).pipe(Effect.provide(testLayer)),
  );
});
