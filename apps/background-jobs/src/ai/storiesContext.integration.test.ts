import type { Prisma } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { conversationSourceKey } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { AUSTIN_CTX, BRUNO_CTX, createAllDbsLayer, seedPost } from "@reintersect/zero/test";
import { Array, Effect, Option, Order } from "effect";
import { agentChatStoryLines, STORY_CONTEXT_LIMIT, storyContextLines } from "#ai/storiesContext";
import { Audience } from "#ai/tools/audience";
import { storyPermalink } from "#ai/tools/stories/links";
import { StoryContextSource } from "#ai/types";
import { loadConversationPrivacy } from "#services/conversationPrivacy";
import {
  ACCESS_TEST_TIMEOUT,
  CONNECTED_CIRCLE_ID,
  EVERYONE_PRIVATE_CIRCLE_ID,
  EXTERNAL_CIRCLE_ID,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { seedOutsidePerson } from "#stories/write/waitingTestFixtures";

const AT = new Date("2026-10-20T09:00:00.000Z");

const minutesAfter = (minutes: number) => new Date(AT.getTime() + minutes * 60_000);

interface StorySeed {
  readonly id: string;
  readonly minute?: number;
  readonly data?: Partial<Prisma.StoryUncheckedCreateInput>;
}

const seedStories = (stories: ReadonlyArray<StorySeed>) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.forEach(stories, ({ id, minute = 0, data = {} }) =>
      db.story.create({
        data: {
          id,
          organizationId: REINTERSECT_ORG_ID,
          audienceKind: "workspace",
          createdByKind: "agent",
          title: `Story ${id}`,
          whereStands: `Where ${id} stands.`,
          phase: "doing",
          lastActivityAt: minutesAfter(minute),
          ...data,
        },
      }),
    ),
  );

const sourceRow = (storyId: string, postId: string, state: "active" | "removed" = "active") => ({
  storyId,
  organizationId: REINTERSECT_ORG_ID,
  kind: "conversation" as const,
  sourceKey: conversationSourceKey(postId),
  postId,
  assignedBy: "person" as const,
  assignedRule: "person" as const,
  state,
  occurredAt: AT,
  lastActivityAt: AT,
});

const attach = (postId: string, storyIds: ReadonlyArray<string>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySource.createMany({
      data: Array.map(storyIds, (storyId) => sourceRow(storyId, postId)),
    }),
  );

const circleAudience = (circleId: string) =>
  Audience.Circle({
    circleId,
    allowedCircleIds: [circleId],
    sourcePostId: "source-post",
    sourceReplyId: Option.none(),
  });

interface LinesOptions {
  readonly reader: typeof BRUNO_CTX;
  readonly audience: Audience;
  readonly postId: string;
}

const conversationLines = ({ reader, audience, postId }: LinesOptions) =>
  storyContextLines({
    reader,
    audience,
    source: StoryContextSource.Conversation({ conversationId: postId }),
  });

const lineIds = (options: LinesOptions) =>
  Effect.map(conversationLines(options), (lines) => Array.map(lines, ({ storyId }) => storyId));

describe("storyContextLines", () => {
  it.effect(
    "lists at most three live stories the conversation belongs to, most recently active first",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;

        const postId = yield* seedPost({ teamId: PUBLIC_CIRCLE_ID });

        yield* seedStories([
          { id: "oldest", minute: 1 },
          { id: "older", minute: 2 },
          { id: "newer", minute: 3, data: { emoji: "🚀", title: "Billing migration" } },
          {
            id: "newest",
            minute: 4,
            data: {
              phase: "waiting",
              waitingOnMemberIds: [FABIA_MEMBER_ID, AUSTIN_MEMBER_ID],
              whereStands: null,
            },
          },
          { id: "dismissed", minute: 5, data: { dismissedAt: AT } },
          { id: "removed", minute: 6 },
          { id: "unrelated", minute: 7 },
        ]);
        yield* attach(postId, ["oldest", "older", "newer", "newest", "dismissed"]);
        yield* db.storySource.create({ data: sourceRow("removed", postId, "removed") });

        const lines = yield* conversationLines({
          reader: BRUNO_CTX,
          audience: Audience.Caller(),
          postId,
        });

        expect(lines).toHaveLength(STORY_CONTEXT_LIMIT);
        expect(lines).toStrictEqual([
          {
            storyId: "newest",
            url: storyPermalink("newest"),
            text: "Story newest: Waiting on Fabia Becaus and Austin Powers.",
          },
          {
            storyId: "newer",
            url: storyPermalink("newer"),
            text: "🚀 Billing migration: Doing. Where newer stands.",
          },
          {
            storyId: "older",
            url: storyPermalink("older"),
            text: "Story older: Doing. Where older stands.",
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "names the outside people a story waits on after its members, a guess as probably",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const postId = yield* seedPost({ teamId: PUBLIC_CIRCLE_ID });
        const dana = yield* seedOutsidePerson({ name: "Dana Scully" });
        const eve = yield* seedOutsidePerson({ name: "Eve Moneypenny" });

        yield* seedStories([
          {
            id: "vendor",
            minute: 2,
            data: {
              phase: "waiting",
              waitingOnMemberIds: [FABIA_MEMBER_ID],
              waitingOnPersonIds: [dana, eve, "person-gone"],
              waitingOnProbablePersonIds: [eve],
              whereStands: null,
            },
          },
          {
            id: "moved-on",
            minute: 1,
            data: {
              waitingOnMemberIds: [FABIA_MEMBER_ID],
              waitingOnPersonIds: [dana],
              whereStands: null,
            },
          },
        ]);
        yield* attach(postId, ["vendor", "moved-on"]);

        const lines = yield* conversationLines({
          reader: BRUNO_CTX,
          audience: Audience.Caller(),
          postId,
        });

        expect(Array.map(lines, ({ text }) => text)).toStrictEqual([
          "Story vendor: Waiting on Fabia Becaus, Dana Scully and Eve Moneypenny (probably).",
          "Story moved-on: Doing.",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves out stories a narrower audience can't read",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const postId = yield* seedPost({ teamId: PUBLIC_CIRCLE_ID });

        yield* seedStories([
          { id: "workspace", minute: 1 },
          {
            id: "private-circle",
            minute: 2,
            data: { audienceKind: "circle", audienceTeamId: PRIVATE_CIRCLE_ID },
          },
          {
            id: "bruno-only",
            minute: 3,
            data: { audienceKind: "member", audienceMemberId: BRUNO_MEMBER_ID },
          },
        ]);
        yield* attach(postId, ["workspace", "private-circle", "bruno-only"]);

        expect(
          yield* lineIds({ reader: BRUNO_CTX, audience: Audience.Caller(), postId }),
        ).toStrictEqual(["bruno-only", "private-circle", "workspace"]);
        expect(
          yield* lineIds({ reader: AUSTIN_CTX, audience: Audience.Caller(), postId }),
        ).toStrictEqual(["workspace"]);
        expect(
          yield* lineIds({ reader: BRUNO_CTX, audience: circleAudience(PUBLIC_CIRCLE_ID), postId }),
        ).toStrictEqual(["workspace"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "returns nothing in a connected or external circle",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const connectedPostId = yield* seedPost({ teamId: CONNECTED_CIRCLE_ID });
        const externalPostId = yield* seedPost({ teamId: EXTERNAL_CIRCLE_ID });

        yield* seedStories([
          { id: "connected-workspace" },
          {
            id: "connected-circle",
            data: { audienceKind: "circle", audienceTeamId: CONNECTED_CIRCLE_ID },
          },
          { id: "external-workspace" },
        ]);
        yield* attach(connectedPostId, ["connected-workspace", "connected-circle"]);
        yield* attach(externalPostId, ["external-workspace"]);

        expect(
          yield* lineIds({
            reader: BRUNO_CTX,
            audience: circleAudience(CONNECTED_CIRCLE_ID),
            postId: connectedPostId,
          }),
        ).toStrictEqual([]);
        expect(
          yield* lineIds({
            reader: BRUNO_CTX,
            audience: circleAudience(EXTERNAL_CIRCLE_ID),
            postId: externalPostId,
          }),
        ).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "finds a pair's stories through any of their direct message windows",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* seedStories([
          {
            id: "pair-story",
            minute: 1,
            data: {
              audienceKind: "pair",
              audiencePairAId: BRUNO_MEMBER_ID,
              audiencePairBId: FABIA_MEMBER_ID,
            },
          },
          { id: "workspace-here", minute: 2 },
          { id: "workspace-elsewhere", minute: 3 },
        ]);

        const window = (storyId: string, first: string, members: ReadonlyArray<string>) => {
          const [memberAId, memberBId] = Array.sort(members, Order.string);

          return {
            storyId,
            organizationId: REINTERSECT_ORG_ID,
            kind: "dmWindow" as const,
            sourceKey: `dm:${first}`,
            dmFirstMessageId: first,
            dmMemberAId: memberAId,
            dmMemberBId: memberBId,
            assignedBy: "machine" as const,
            assignedRule: "cluster" as const,
            occurredAt: AT,
            lastActivityAt: AT,
          };
        };

        yield* db.storySource.createMany({
          data: [
            window("pair-story", "dm-first-1", [BRUNO_MEMBER_ID, FABIA_MEMBER_ID]),
            window("workspace-here", "dm-first-2", [FABIA_MEMBER_ID, BRUNO_MEMBER_ID]),
            window("workspace-elsewhere", "dm-first-3", [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID]),
          ],
        });

        const pairLines = (left: string, right: string) =>
          Effect.map(
            storyContextLines({
              reader: BRUNO_CTX,
              audience: Audience.Pair({
                memberIds: [left, right],
                allowedCircleIds: [],
                sourceMessageId: "source-dm",
              }),
              source: StoryContextSource.DirectMessages({ memberIds: [left, right] }),
            }),
            (lines) => Array.map(lines, ({ storyId }) => storyId),
          );

        expect(yield* pairLines(FABIA_MEMBER_ID, BRUNO_MEMBER_ID)).toStrictEqual([
          "workspace-here",
          "pair-story",
        ]);
        expect(yield* pairLines(BRUNO_MEMBER_ID, FABIA_MEMBER_ID)).toStrictEqual([
          "workspace-here",
          "pair-story",
        ]);
        expect(yield* pairLines(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID)).toStrictEqual([
          "workspace-elsewhere",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});

const CHAT_ID = "stories-context-chat";

const CONNECTED_SHARE_CHAT_ID = "stories-context-chat-connected-share";

const EXTERNAL_RUN_CHAT_ID = "stories-context-chat-external-run";

const CONNECTED_ASK_CHAT_ID = "stories-context-chat-connected-ask";

const OPEN_SHARE_CHAT_ID = "stories-context-chat-open-share";

interface ChatSeed {
  readonly id: string;
  readonly data?: Partial<Prisma.MemberAgentConversationUncheckedCreateInput>;
}

const seedChats = (chats: ReadonlyArray<ChatSeed>) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.forEach(chats, ({ id, data = {} }) =>
      db.memberAgentConversation.create({
        data: { id, memberId: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID, ...data },
      }),
    ),
  );

const chatSourceRow = (storyId: string, chatId: string) => ({
  storyId,
  organizationId: REINTERSECT_ORG_ID,
  kind: "agentChat" as const,
  sourceKey: `chat:${chatId}`,
  agentConversationId: chatId,
  assignedBy: "person" as const,
  assignedRule: "person" as const,
  occurredAt: AT,
  lastActivityAt: AT,
});

const chatStoryIds = (chatId: string) =>
  Effect.gen(function* () {
    const privateConversation = yield* loadConversationPrivacy(chatId).pipe(
      Effect.provideService(CurrentUser, BRUNO_CTX),
    );
    const lines = yield* agentChatStoryLines({ chatId, privateConversation, user: BRUNO_CTX });

    return Array.map(lines, ({ storyId }) => storyId);
  });

describe("agentChatStoryLines", () => {
  it.effect(
    "narrows an agent chat's stories to what every reader can read once the chat is shared",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* seedChats([{ id: CHAT_ID }]);
        yield* seedStories([
          {
            id: "pair-story",
            minute: 1,
            data: {
              audienceKind: "pair",
              audiencePairAId: BRUNO_MEMBER_ID,
              audiencePairBId: FABIA_MEMBER_ID,
            },
          },
          {
            id: "circle-story",
            minute: 2,
            data: { audienceKind: "circle", audienceTeamId: EVERYONE_PRIVATE_CIRCLE_ID },
          },
          { id: "workspace-story", minute: 3 },
        ]);
        yield* db.storySource.createMany({
          data: Array.map(["pair-story", "circle-story", "workspace-story"], (storyId) =>
            chatSourceRow(storyId, CHAT_ID),
          ),
        });

        expect(yield* chatStoryIds(CHAT_ID)).toStrictEqual([
          "workspace-story",
          "circle-story",
          "pair-story",
        ]);

        yield* db.memberAgentConversation.update({
          where: { id: CHAT_ID },
          data: {
            sharedWithCircles: {
              create: { teamId: EVERYONE_PRIVATE_CIRCLE_ID, permission: "read" },
            },
          },
        });

        expect(yield* chatStoryIds(CHAT_ID)).toStrictEqual(["workspace-story", "circle-story"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "returns nothing in a chat started from or shared to a connected or external circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;

        const connectedPostId = yield* seedPost({ teamId: CONNECTED_CIRCLE_ID });
        const externalPostId = yield* seedPost({ teamId: EXTERNAL_CIRCLE_ID });

        yield* seedChats([
          {
            id: CONNECTED_SHARE_CHAT_ID,
            data: {
              sharedWithCircles: { create: { teamId: CONNECTED_CIRCLE_ID, permission: "read" } },
            },
          },
          {
            id: EXTERNAL_RUN_CHAT_ID,
            data: {
              purpose: "execute",
              initiatedFromPostId: externalPostId,
              sharedWithCircles: { create: { teamId: EXTERNAL_CIRCLE_ID, permission: "read" } },
            },
          },
          { id: CONNECTED_ASK_CHAT_ID, data: { initiatedFromPostId: connectedPostId } },
          {
            id: OPEN_SHARE_CHAT_ID,
            data: {
              sharedWithCircles: {
                create: { teamId: EVERYONE_PRIVATE_CIRCLE_ID, permission: "read" },
              },
            },
          },
        ]);
        yield* seedStories([{ id: "workspace-story" }]);
        yield* db.storySource.createMany({
          data: Array.map(
            [
              CONNECTED_SHARE_CHAT_ID,
              EXTERNAL_RUN_CHAT_ID,
              CONNECTED_ASK_CHAT_ID,
              OPEN_SHARE_CHAT_ID,
            ],
            (chatId) => chatSourceRow("workspace-story", chatId),
          ),
        });

        expect(yield* chatStoryIds(CONNECTED_SHARE_CHAT_ID)).toStrictEqual([]);
        expect(yield* chatStoryIds(EXTERNAL_RUN_CHAT_ID)).toStrictEqual([]);
        expect(yield* chatStoryIds(CONNECTED_ASK_CHAT_ID)).toStrictEqual([]);
        expect(yield* chatStoryIds(OPEN_SHARE_CHAT_ID)).toStrictEqual(["workspace-story"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
