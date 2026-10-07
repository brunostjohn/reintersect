import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import {
  BRUNO_MEMBER_ID,
  brunoContext,
  createAllDbsLayer,
  seedConversation,
} from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  BROKEN_CHAT_BODY,
  MENTION_LINK_CHAT_BODY,
  MENTION_LINK_CHAT_TEXT,
} from "#calls/chatTextFixtures";
import { INDEXABLE_CALL_WHERE } from "#jobs/meilisearch/callTranscriptDocuments";
import { CALL_ORIGIN_MS, CALL_ROW, CALL_SEGMENTS } from "#jobs/meilisearch/callTranscriptFixtures";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import { memberActorRow } from "#testFixtures/actors";
import { ReadConversationLive } from "./readConversation";

const SUBJECT = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const textDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const author = (firstName: string, lastName: string) =>
  memberActorRow({ id: `member-${firstName.toLowerCase()}`, user: { firstName, lastName } });
const at = (minute: number) => new Date(`2026-09-01T10:${String(minute).padStart(2, "0")}:00.000Z`);

interface IdFilter {
  readonly where: { readonly id: { readonly in: ReadonlyArray<string> } };
}

const withIds = <Row extends { readonly id: string }>(rows: ReadonlyArray<Row>) =>
  vi.fn(({ where }: IdFilter) =>
    Effect.succeed(rows.filter((row) => where.id.in.includes(row.id))),
  );

const USER_MESSAGES = [
  { id: "message-1", createdAt: at(1), content: textDocument("What did we settle on?") },
  { id: "message-3", createdAt: at(3), content: textDocument("And the rollback?") },
  { id: "message-5", createdAt: at(5), content: textDocument("Thanks.") },
].map((row) => ({
  ...row,
  author: { user: { firstName: "Ada", lastName: "Lovelace", name: null } },
}));

const ASSISTANT_MESSAGES = [
  {
    id: "message-2",
    createdAt: at(2),
    segments: [{ part: { type: "text", text: "Deploy from dev." } }],
  },
  {
    id: "message-4",
    createdAt: at(4),
    segments: [{ part: { type: "text", text: "Roll back with the previous tag." } }],
  },
];

const agentLayer = (conversation: unknown) => {
  const findConversation = vi.fn(() => Effect.succeed(conversation));
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, SUBJECT),
    Layer.succeed(PrismaService, {
      call: { findFirst: () => Effect.succeed(null) },
      memberAgentConversation: { findFirst: findConversation },
      memberAgentConversationAssistantMessage: { findMany: withIds(ASSISTANT_MESSAGES) },
      memberAgentConversationUserMessage: { findMany: withIds(USER_MESSAGES) },
      teamMessageBoardPost: { findFirst: () => Effect.succeed(null) },
      teamMessageBoardPostComment: { findMany: () => Effect.succeed([]) },
    } as never),
  );

  return { findConversation, layer };
};

const AGENT_CONVERSATION = {
  id: "conversation-1",
  title: "Deploy plan",
  assistantMessages: ASSISTANT_MESSAGES.map(({ createdAt, id }) => ({ createdAt, id })),
  userMessages: USER_MESSAGES.map(({ createdAt, id }) => ({ createdAt, id })),
};

const POST = {
  id: "post-1",
  title: textDocument("Launch plan"),
  content: textDocument("Here is the plan."),
  createdAt: at(1),
  author: author("Grace", "Hopper"),
  team: { slug: "launch" },
  comments: [
    { id: "reply-1", createdAt: at(2) },
    { id: "reply-2", createdAt: at(3) },
  ],
};

const REPLIES = [
  {
    id: "reply-1",
    repliesToId: null,
    content: textDocument("The readiness review comes first."),
    createdAt: at(2),
    author: author("Ada", "Lovelace"),
  },
  {
    id: "reply-2",
    repliesToId: "reply-1",
    content: textDocument("Agreed."),
    createdAt: at(3),
    author: author("Katherine", "Johnson"),
  },
];

const POST_RESOURCES = [
  {
    boundBy: "post",
    externalRef: "linear:issue:REI-42",
    provider: "Linear",
    reason: null,
    resource: {
      authorLogin: null,
      authorName: "Fabia Costa",
      description: "Onboarding drops members on step three.",
      details: { _tag: "linear", kind: "issue", stateType: "started" },
      goneAt: null,
      state: "In Progress",
      title: "REI-42 Onboarding drop-off",
      url: "https://linear.app/reintersect/issue/REI-42",
    },
  },
  {
    boundBy: "post",
    externalRef: "granola:note:note-1",
    provider: "Granola",
    reason: null,
    resource: {
      authorLogin: null,
      authorName: null,
      description: "## Rollout\n\n- Mobile drafts land first\n  - Desktop follows next week",
      details: { _tag: "granola", folderIds: [] },
      goneAt: new Date("2026-09-10T00:00:00.000Z"),
      state: null,
      title: "Launch retro",
      url: "https://notes.granola.ai/note-1",
    },
  },
];

const POST_LINKS = [
  {
    fromPostId: "post-1",
    toPostId: "post-2",
    kind: "mention",
    reason: null,
    score: null,
    fromPost: { id: "post-1", title: POST.title, team: { slug: "launch" } },
    toPost: { id: "post-2", title: textDocument("Rollback plan"), team: { slug: "launch" } },
  },
];

const POST_LAYER = Layer.mergeAll(
  Layer.succeed(CurrentUser, SUBJECT),
  Layer.succeed(PrismaService, {
    call: { findFirst: () => Effect.succeed(null) },
    memberAgentConversation: { findFirst: () => Effect.succeed(null) },
    memberAgentConversationAssistantMessage: { findMany: () => Effect.succeed([]) },
    memberAgentConversationUserMessage: { findMany: () => Effect.succeed([]) },
    postLink: { findMany: () => Effect.succeed(POST_LINKS) },
    postResource: { findMany: () => Effect.succeed(POST_RESOURCES) },
    teamMessageBoardPost: { findFirst: () => Effect.succeed(POST) },
    teamMessageBoardPostComment: { findMany: withIds(REPLIES) },
  } as never),
);

const callLayer = (call = CALL_ROW) => {
  const findCall = vi.fn(() => Effect.succeed(call));
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, SUBJECT),
    Layer.succeed(PrismaService, {
      call: { findFirst: findCall },
      callTranscriptSegment: { findMany: () => Effect.succeed(CALL_SEGMENTS) },
      memberAgentConversation: { findFirst: () => Effect.succeed(null) },
      teamMessageBoardPost: { findFirst: () => Effect.succeed(null) },
    } as never),
  );

  return { findCall, layer };
};

const callAt = (offsetMs: number) => new Date(CALL_ORIGIN_MS + offsetMs);

describe("ReadConversation", () => {
  it.effect("reads a call's turns and chat in time order under its recap link", () => {
    const { findCall, layer } = callLayer();

    return ReadConversationLive({ conversationId: "call-1" }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(findCall).toHaveBeenCalledWith(
            expect.objectContaining({
              where: {
                ...INDEXABLE_CALL_WHERE,
                id: "call-1",
                organizationId: SUBJECT.orgId,
                team: activeCircleWhere(SUBJECT),
              },
            }),
          );
          expect(conversation).toStrictEqual({
            conversationId: "call-1",
            kind: "call",
            title: "Launch plan",
            permalink: `${appUrl}/circles/launch/conversation/post-1/call/call-1/summary`,
            messages: [
              {
                messageId: "callturn_call-1_0",
                role: "person",
                authorName: "Ada Lovelace",
                createdAt: callAt(0),
                text: "We ship Friday. After the review.",
              },
              {
                messageId: "callchat_chat-1",
                role: "person",
                authorName: "Sam",
                createdAt: callAt(3000),
                text: "Here is the launch doc.",
              },
              {
                messageId: "callturn_call-1_2",
                role: "person",
                authorName: "Sam",
                createdAt: callAt(5000),
                text: "Works for me.",
              },
              {
                messageId: "callturn_call-1_3",
                role: "agent",
                authorName: null,
                createdAt: callAt(7000),
                text: "Noted the launch date.",
              },
            ],
            hasEarlier: false,
            hasLater: false,
          });
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("names a person who joined from a connected workspace with their workspace", () => {
    const { layer } = callLayer({
      ...CALL_ROW,
      participants: CALL_ROW.participants.map((participant) =>
        participant.kind === "guest"
          ? {
              ...participant,
              kind: "external" as const,
              actor: { externalWorkspaceName: "Rocicorp" },
            }
          : participant,
      ),
    });

    return ReadConversationLive({ conversationId: "call-1" }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(
            conversation.messages
              .filter(({ authorName }) => authorName?.startsWith("Sam"))
              .map(({ authorName }) => authorName),
          ).toEqual(["Sam · Rocicorp", "Sam · Rocicorp"]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("reads call chat as markdown and skips a message it cannot read", () => {
    const { layer } = callLayer({
      ...CALL_ROW,
      chatMessages: [
        {
          id: "chat-6",
          participantId: "participant-sam",
          body: BROKEN_CHAT_BODY,
          createdAt: callAt(2500),
        },
        {
          id: "chat-7",
          participantId: "participant-sam",
          body: MENTION_LINK_CHAT_BODY,
          createdAt: callAt(3000),
        },
      ],
    });

    return ReadConversationLive({
      conversationId: "call-1",
      aroundMessageId: "callchat_chat-7",
    }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation.messages).toContainEqual({
            messageId: "callchat_chat-7",
            role: "person",
            authorName: "Sam",
            createdAt: callAt(3000),
            text: MENTION_LINK_CHAT_TEXT,
          });
          expect(conversation.messages.map(({ messageId }) => messageId)).not.toContain(
            "callchat_chat-6",
          );
          expect(conversation.messages.map(({ text }) => text).join("\n")).not.toContain(
            '"type":"doc"',
          );
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("centres a call on the turn holding a cited segment", () => {
    const { layer } = callLayer();

    return ReadConversationLive({
      conversationId: "call-1",
      aroundMessageId: "callturn_call-1_2",
      limit: 1,
    }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation.messages.map(({ messageId }) => messageId)).toStrictEqual([
            "callturn_call-1_2",
          ]);
          expect(conversation.hasEarlier).toBe(true);
          expect(conversation.hasLater).toBe(true);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("centres a call on a chat message", () => {
    const { layer } = callLayer();

    return ReadConversationLive({
      conversationId: "call-1",
      aroundMessageId: "callchat_chat-1",
      limit: 1,
    }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation.messages.map(({ messageId }) => messageId)).toStrictEqual([
            "callchat_chat-1",
          ]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("centres a call on the whole message behind a later chunk of it", () => {
    const { layer } = callLayer();

    return Effect.all([
      ReadConversationLive({
        conversationId: "call-1",
        aroundMessageId: "callchat_chat-1_p1",
        limit: 1,
      }),
      ReadConversationLive({
        conversationId: "call-1",
        aroundMessageId: "callturn_call-1_1_p2",
        limit: 1,
      }),
    ]).pipe(
      Effect.tap(([chat, turn]) =>
        Effect.sync(() => {
          expect(chat.messages.map(({ messageId }) => messageId)).toStrictEqual([
            "callchat_chat-1",
          ]);
          expect(turn.messages.map(({ messageId }) => messageId)).toStrictEqual([
            "callturn_call-1_0",
          ]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("only opens a top-level chat the member owns, takes part in, or was shared", () => {
    const { findConversation, layer } = agentLayer(AGENT_CONVERSATION);

    return ReadConversationLive({ conversationId: "conversation-1" }).pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          expect(findConversation).toHaveBeenCalledWith(
            expect.objectContaining({
              where: {
                id: "conversation-1",
                deletedAt: null,
                parentId: null,
                organizationId: SUBJECT.orgId,
                OR: [
                  { memberId: SUBJECT.memberId },
                  { participants: { some: { memberId: SUBJECT.memberId } } },
                  { sharedWithMembers: { some: { memberId: SUBJECT.memberId } } },
                  { sharedWithCircles: { some: { team: activeCircleWhere(SUBJECT) } } },
                ],
              },
            }),
          );
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("reports a chat the member cannot read as not found", () => {
    const { layer } = agentLayer(null);

    return ReadConversationLive({ conversationId: "conversation-1" }).pipe(
      Effect.flip,
      Effect.tap((error) =>
        Effect.sync(() => {
          expect(error._tag).toBe("ConversationNotFoundError");
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("says an id that matches nothing looks cut short when it is too short", () => {
    const { layer } = agentLayer(null);

    return ReadConversationLive({ conversationId: "k47vkayl" }).pipe(
      Effect.flip,
      Effect.tap((error) =>
        Effect.sync(() => {
          expect(error).toMatchObject({
            _tag: "ConversationNotFoundError",
            conversationId: "k47vkayl",
            guidance: expect.stringContaining("looks cut short"),
          });
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("says it reads every kind of conversation when a full id matches nothing", () => {
    const { layer } = agentLayer(null);

    return ReadConversationLive({ conversationId: "k47vkayl295kfid9kx1ha3up" }).pipe(
      Effect.flip,
      Effect.tap((error) =>
        Effect.sync(() => {
          expect(error).toMatchObject({
            _tag: "ConversationNotFoundError",
            guidance: expect.stringContaining("ReadConversation opens all three"),
          });
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("centres the window on the message a hit points at", () => {
    const { layer } = agentLayer(AGENT_CONVERSATION);

    return ReadConversationLive({
      conversationId: "conversation-1",
      aroundMessageId: "agent_message-3",
      limit: 2,
    }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation).toMatchObject({
            conversationId: "conversation-1",
            kind: "agent",
            title: "Deploy plan",
            permalink: `${appUrl}/agents/conversation-1`,
            hasEarlier: true,
            hasLater: true,
          });
          expect(conversation.messages).toStrictEqual([
            {
              messageId: "agent_message-2",
              role: "agent",
              authorName: null,
              createdAt: at(2),
              text: "Deploy from dev.",
            },
            {
              messageId: "agent_message-3",
              role: "person",
              authorName: "Ada Lovelace",
              createdAt: at(3),
              text: "And the rollback?",
            },
          ]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("reads the latest messages when no hit is named", () => {
    const { layer } = agentLayer(AGENT_CONVERSATION);

    return ReadConversationLive({ conversationId: "conversation-1", limit: 2 }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation.messages.map(({ messageId }) => messageId)).toStrictEqual([
            "agent_message-4",
            "agent_message-5",
          ]);
          expect(conversation.hasEarlier).toBe(true);
          expect(conversation.hasLater).toBe(false);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("falls through to a Circle conversation and its replies", () =>
    ReadConversationLive({ conversationId: "post-1" }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation).toMatchObject({
            conversationId: "post-1",
            kind: "post",
            title: "Launch plan",
            permalink: `${appUrl}/circles/launch/conversation/post-1`,
            hasEarlier: false,
            hasLater: false,
          });
          expect(conversation.messages).toStrictEqual([
            {
              messageId: "post_post-1",
              role: "person",
              authorName: "Grace Hopper",
              createdAt: at(1),
              text: "Here is the plan.",
            },
            {
              messageId: "reply_reply-1",
              role: "person",
              authorName: "Ada Lovelace",
              createdAt: at(2),
              text: "The readiness review comes first.",
            },
            {
              messageId: "reply_reply-2",
              role: "person",
              authorName: "Katherine Johnson",
              createdAt: at(3),
              text: "Agreed.",
            },
          ]);
        }),
      ),
      Effect.provide(POST_LAYER),
    ),
  );

  it.effect("centres a Circle conversation on the reply a hit points at", () =>
    ReadConversationLive({
      conversationId: "post-1",
      aroundMessageId: "reply_reply-2",
      limit: 1,
    }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation.messages.map(({ messageId }) => messageId)).toStrictEqual([
            "reply_reply-2",
          ]);
          expect(conversation.hasEarlier).toBe(true);
          expect(conversation.hasLater).toBe(false);
        }),
      ),
      Effect.provide(POST_LAYER),
    ),
  );

  it.effect("carries the ledger of everything the Circle conversation is connected to", () =>
    ReadConversationLive({ conversationId: "post-1" }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation.resources).toStrictEqual([
            {
              kind: "issue",
              provider: "Linear",
              title: "REI-42 Onboarding drop-off",
              url: "https://linear.app/reintersect/issue/REI-42",
              state: "In Progress",
              status: "In Progress",
              gone: false,
              author: "Fabia Costa",
              description: "Onboarding drops members on step three.",
              relationship: "linked",
              reason: null,
            },
            {
              kind: "note",
              provider: "Granola",
              title: "Launch retro",
              url: "https://notes.granola.ai/note-1",
              state: null,
              status: "Notes",
              gone: true,
              author: null,
              description: "## Rollout - Mobile drafts land first - Desktop follows next week",
              relationship: "linked",
              reason: null,
            },
            {
              kind: "conversation",
              provider: null,
              title: "Rollback plan",
              url: `${appUrl}/circles/launch/conversation/post-2`,
              state: null,
              status: null,
              gone: false,
              author: null,
              description: null,
              relationship: "mentions",
              reason: null,
            },
          ]);
        }),
      ),
      Effect.provide(POST_LAYER),
    ),
  );

  it.effect("leaves the ledger off a chat conversation", () => {
    const { layer } = agentLayer(AGENT_CONVERSATION);

    return ReadConversationLive({ conversationId: "conversation-1" }).pipe(
      Effect.tap((conversation) =>
        Effect.sync(() => {
          expect(conversation.resources).toBeUndefined();
        }),
      ),
      Effect.provide(layer),
    );
  });
});

describe("ReadConversation against the database", () => {
  it.effect("names the member who wrote each message in an agent chat", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const conversationId = yield* seedConversation({
        memberId: BRUNO_MEMBER_ID,
        lastMessageAt: at(1),
      });
      yield* db.memberAgentConversationUserMessage.create({
        data: {
          id: "read-conversation-message",
          conversationId,
          authorId: BRUNO_MEMBER_ID,
          content: textDocument("What did we settle on?"),
          createdAt: at(1),
        },
      });

      const conversation = yield* ReadConversationLive({ conversationId }).pipe(
        Effect.provideService(CurrentUser, brunoContext),
      );

      expect(conversation.messages).toStrictEqual([
        {
          messageId: "agent_read-conversation-message",
          role: "person",
          authorName: "Bruno St John",
          createdAt: at(1),
          text: "What did we settle on?",
        },
      ]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
