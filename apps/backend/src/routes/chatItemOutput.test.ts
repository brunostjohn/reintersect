import { HttpServerResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { agentItemOutput } from "#routes/chatItemOutput";

const TEST_LAYER = createAllDbsLayer({ seed: true });

const CONNECTOR_OUTPUT = {
  successful: true,
  error: null,
  data: {
    results: [
      {
        tool_slug: "LINEAR_LIST_ISSUES",
        index: 0,
        error: null,
        response: { successful: true, data: { issues: [{ id: "REI-1", title: "Ship it" }] } },
      },
    ],
    total_count: 1,
    success_count: 1,
    error_count: 0,
  },
};

const paidAs = (memberId: string, userId: string) =>
  new Paid({
    paid: true,
    org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
    member: {
      id: memberId,
      role: "member",
      userId,
      organizationId: REINTERSECT_ORG_ID,
      createdAt: new Date(0),
    },
    session: { userId, activeOrganizationId: REINTERSECT_ORG_ID },
    user: { id: userId, email: `${userId}@example.com` },
  });

const OWNER = paidAs(BRUNO_MEMBER_ID, BRUNO_USER_ID);
const SHARED_READER = paidAs(FABIA_MEMBER_ID, FABIA_USER_ID);
const OUTSIDER = paidAs(AUSTIN_MEMBER_ID, AUSTIN_USER_ID);

const seedItem = Effect.fn("test.seedItem")(function* (
  conversationId: string,
  output: Option.Option<unknown>,
) {
  const db = yield* PrismaService;

  const message = yield* db.memberAgentConversationAssistantMessage.create({
    data: { conversationId, message: { id: "reply", role: "assistant", parts: [] } },
    select: { id: true },
  });
  const item = yield* db.memberAgentConversationAssistantItem.create({
    data: {
      id: `${message.id}:1`,
      conversationId,
      assistantMessageId: message.id,
      partIndex: 1,
      stepIndex: 0,
      type: "tool-ExecuteConnectorTools",
      toolCallId: "call-1",
      preview: {
        type: "tool-ExecuteConnectorTools",
        toolCallId: "call-1",
        state: "output-available",
        hasDetail: true,
      },
    },
    select: { id: true },
  });

  yield* Effect.transposeMapOption(output, (stored) =>
    db.memberAgentConversationAssistantItemOutput.create({
      data: { itemId: item.id, conversationId, output: stored },
    }),
  );

  return item.id;
});

const seedConversations = Effect.gen(function* () {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      conversationType: "claudeCode",
      sharedWithMembers: { create: { memberId: FABIA_MEMBER_ID, permission: "read" } },
    },
    select: { id: true },
  });
  const subagent = yield* db.memberAgentConversation.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      parentId: conversation.id,
    },
    select: { id: true },
  });
  const other = yield* db.memberAgentConversation.create({
    data: { memberId: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID },
    select: { id: true },
  });

  return {
    conversationId: conversation.id,
    subagentId: subagent.id,
    otherConversationId: other.id,
    itemId: yield* seedItem(conversation.id, Option.some(CONNECTOR_OUTPUT)),
    inlineItemId: yield* seedItem(conversation.id, Option.none()),
    subagentItemId: yield* seedItem(subagent.id, Option.some("raw subagent output")),
  };
});

const readOutput = Effect.fn("test.readOutput")(function* (
  options: Parameters<typeof agentItemOutput>[0],
) {
  const response = HttpServerResponse.toWeb(yield* agentItemOutput(options));
  const body: unknown = yield* Effect.promise(() => response.json());

  return { status: response.status, cacheControl: response.headers.get("cache-control"), body };
});

describe("chat item output", () => {
  it.effect("returns the stored output to the owner without a shared cache", () =>
    Effect.gen(function* () {
      const { conversationId, itemId } = yield* seedConversations;

      const read = yield* readOutput({ conversationId, itemId });

      expect(read).toStrictEqual({
        status: 200,
        cacheControl: "private, no-store",
        body: { output: CONNECTOR_OUTPUT },
      });
    }).pipe(Effect.provideService(CurrentPaid, OWNER), Effect.provide(TEST_LAYER)),
  );

  it.effect("returns the stored output to a member the conversation is shared with", () =>
    Effect.gen(function* () {
      const { conversationId, itemId, subagentId, subagentItemId } = yield* seedConversations;

      const shared = yield* readOutput({ conversationId, itemId });
      const subagent = yield* readOutput({
        conversationId: subagentId,
        itemId: subagentItemId,
      });

      expect(shared.body).toStrictEqual({ output: CONNECTOR_OUTPUT });
      expect(subagent.body).toStrictEqual({ output: "raw subagent output" });
    }).pipe(Effect.provideService(CurrentPaid, SHARED_READER), Effect.provide(TEST_LAYER)),
  );

  it.effect("hides the output from a member who cannot read the conversation", () =>
    Effect.gen(function* () {
      const { conversationId, itemId, subagentId, subagentItemId } = yield* seedConversations;

      const direct = yield* agentItemOutput({ conversationId, itemId }).pipe(Effect.flip);
      const subagent = yield* agentItemOutput({
        conversationId: subagentId,
        itemId: subagentItemId,
      }).pipe(Effect.flip);

      expect(direct._tag).toBe("NotFoundError");
      expect(subagent._tag).toBe("NotFoundError");
    }).pipe(Effect.provideService(CurrentPaid, OUTSIDER), Effect.provide(TEST_LAYER)),
  );

  it.effect("answers not found through another conversation or for an inline output", () =>
    Effect.gen(function* () {
      const { conversationId, otherConversationId, itemId, inlineItemId } =
        yield* seedConversations;

      const elsewhere = yield* agentItemOutput({
        conversationId: otherConversationId,
        itemId,
      }).pipe(Effect.flip);
      const inline = yield* agentItemOutput({ conversationId, itemId: inlineItemId }).pipe(
        Effect.flip,
      );

      expect(elsewhere._tag).toBe("NotFoundError");
      expect(inline._tag).toBe("NotFoundError");
    }).pipe(Effect.provideService(CurrentPaid, OWNER), Effect.provide(TEST_LAYER)),
  );

  it.effect("hides the output of a deleted conversation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { conversationId, itemId } = yield* seedConversations;

      yield* db.memberAgentConversation.update({
        where: { id: conversationId },
        data: { deletedAt: new Date() },
      });

      const error = yield* agentItemOutput({ conversationId, itemId }).pipe(Effect.flip);

      expect(error._tag).toBe("NotFoundError");
    }).pipe(Effect.provideService(CurrentPaid, OWNER), Effect.provide(TEST_LAYER)),
  );
});
