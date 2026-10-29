import type { Prisma } from "@reintersect/database";
import type { AgentConversationContextValue } from "#ai/tools/conversationContext";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  conversationSourceKey,
  STORY_PHASE_RANK,
  type StoryPhase,
} from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { AUSTIN_CTX, BRUNO_CTX, createAllDbsLayer, seedPost } from "@reintersect/zero/test";
import { Array, Effect, Option, Order } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { storyPermalink } from "#ai/tools/stories/links";
import {
  ACCESS_TEST_TIMEOUT,
  CIRCLE_CHAT_ID,
  CONNECTED_CIRCLE_ID,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CHAT_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { seedOutsidePerson } from "#stories/write/waitingTestFixtures";
import { GetStoriesLive } from "./getStories";

const AT = new Date("2026-10-20T09:00:00.000Z");

const minutesAfter = (minutes: number) => new Date(AT.getTime() + minutes * 60_000);

interface StorySeed {
  readonly id: string;
  readonly phase?: StoryPhase;
  readonly minute?: number;
  readonly data?: Partial<Prisma.StoryUncheckedCreateInput>;
}

const seedStories = (stories: ReadonlyArray<StorySeed>) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.forEach(stories, ({ id, phase = "discussing", minute = 0, data = {} }) =>
      db.story.create({
        data: {
          id,
          organizationId: REINTERSECT_ORG_ID,
          audienceKind: "workspace",
          createdByKind: "agent",
          title: `Story ${id}`,
          whereStands: `Where ${id} stands`,
          phase,
          phaseRank: STORY_PHASE_RANK[phase],
          lastActivityAt: minutesAfter(minute),
          ...data,
        },
      }),
    ),
  );

const VISIBILITY_WORLD: ReadonlyArray<StorySeed> = [
  { id: "workspace" },
  {
    id: "private-circle",
    data: { audienceKind: "circle", audienceTeamId: PRIVATE_CIRCLE_ID },
  },
  {
    id: "bruno-and-fabia",
    data: {
      audienceKind: "pair",
      audiencePairAId: BRUNO_MEMBER_ID,
      audiencePairBId: FABIA_MEMBER_ID,
    },
  },
  { id: "bruno-only", data: { audienceKind: "member", audienceMemberId: BRUNO_MEMBER_ID } },
  { id: "dismissed", data: { dismissedAt: AT } },
  { id: "archived", data: { archivedAt: AT } },
];

const circleAudience = (circleId: string) =>
  Audience.Circle({
    circleId,
    allowedCircleIds: [circleId],
    sourcePostId: "source-post",
    sourceReplyId: Option.none(),
  });

const pairAudience = (left: string, right: string) =>
  Audience.Pair({
    memberIds: [left, right],
    allowedCircleIds: [PRIVATE_CIRCLE_ID],
    sourceMessageId: "source-dm",
  });

type ListParameters = Parameters<typeof GetStoriesLive>[0];

interface ListOptions {
  readonly subject: typeof BRUNO_CTX;
  readonly audience: Audience;
  readonly parameters?: ListParameters;
}

const list = ({ subject, audience, parameters = {} }: ListOptions) =>
  GetStoriesLive(parameters).pipe(
    Effect.provideService(CurrentUser, subject),
    Effect.provideService(ToolAudience, audience),
  );

const listedIds = (options: ListOptions) =>
  Effect.map(list(options), ({ stories }) =>
    Array.sort(
      Array.map(stories, ({ storyId }) => storyId),
      Order.string,
    ),
  );

describe("GetStories", () => {
  it.effect(
    "lists only live stories the whole audience can read",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedStories(VISIBILITY_WORLD);
        yield* seedStories([{ id: "merged", data: { mergedIntoStoryId: "workspace" } }]);

        expect(yield* listedIds({ subject: BRUNO_CTX, audience: Audience.Caller() })).toEqual([
          "bruno-and-fabia",
          "bruno-only",
          "private-circle",
          "workspace",
        ]);
        expect(yield* listedIds({ subject: AUSTIN_CTX, audience: Audience.Caller() })).toEqual([
          "workspace",
        ]);
        expect(
          yield* listedIds({
            subject: BRUNO_CTX,
            audience: pairAudience(BRUNO_MEMBER_ID, FABIA_MEMBER_ID),
          }),
        ).toEqual(["bruno-and-fabia", "private-circle", "workspace"]);
        expect(
          yield* listedIds({
            subject: BRUNO_CTX,
            audience: pairAudience(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID),
          }),
        ).toEqual(["workspace"]);
        expect(
          yield* listedIds({ subject: BRUNO_CTX, audience: circleAudience(PRIVATE_CIRCLE_ID) }),
        ).toEqual(["private-circle", "workspace"]);
        expect(
          yield* listedIds({ subject: BRUNO_CTX, audience: circleAudience(CONNECTED_CIRCLE_ID) }),
        ).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "lists only stories every reader of a shared agent chat can read",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedStories(VISIBILITY_WORLD);

        const inChat = (conversationId: string, privateConversation: boolean) =>
          listedIds({ subject: BRUNO_CTX, audience: Audience.Caller() }).pipe(
            Effect.provideService(AgentConversationContext, {
              conversationId,
              memory: { privateConversation },
            } as unknown as AgentConversationContextValue),
          );

        expect(yield* inChat(CIRCLE_CHAT_ID, false)).toEqual([
          "bruno-and-fabia",
          "private-circle",
          "workspace",
        ]);
        expect(yield* inChat(PUBLIC_CHAT_ID, false)).toEqual(["workspace"]);
        expect(yield* inChat(PUBLIC_CHAT_ID, true)).toEqual([
          "bruno-and-fabia",
          "bruno-only",
          "private-circle",
          "workspace",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "orders by phase, then by latest activity, and pages with nextCursor",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedStories([
          { id: "done", phase: "done", minute: 30 },
          { id: "doing-old", phase: "doing", minute: 1 },
          { id: "waiting", phase: "waiting", minute: 0 },
          { id: "doing-new", phase: "doing", minute: 20 },
        ]);

        const reader = { subject: BRUNO_CTX, audience: Audience.Caller() };
        const first = yield* list({ ...reader, parameters: { limit: 2 } });
        const second = yield* list({
          ...reader,
          parameters: { limit: 2, cursor: first.nextCursor },
        });

        expect(Array.map(first.stories, ({ storyId }) => storyId)).toEqual([
          "waiting",
          "doing-new",
        ]);
        expect(first.hasMore).toBe(true);
        expect(Array.map(second.stories, ({ storyId }) => storyId)).toEqual(["doing-old", "done"]);
        expect(second.hasMore).toBe(false);
        expect(first.stories[0]).toEqual({
          storyId: "waiting",
          emoji: null,
          title: "Story waiting",
          phase: "waiting",
          waitingOn: [],
          whereStands: "Where waiting stands",
          lastActivityAt: minutesAfter(0),
          url: storyPermalink("waiting"),
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "names who a waiting story waits on, outside people included, and nobody once it moves on",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const dana = yield* seedOutsidePerson({ name: "Dana Scully" });
        const eve = yield* seedOutsidePerson({ name: "Eve Moneypenny" });
        const waitingOn = {
          waitingOnMemberIds: [FABIA_MEMBER_ID],
          waitingOnPersonIds: [dana, eve, "person-gone"],
          waitingOnProbablePersonIds: [eve],
        };

        yield* seedStories([
          { id: "vendor", phase: "waiting", minute: 2, data: waitingOn },
          { id: "moved-on", phase: "doing", minute: 1, data: waitingOn },
        ]);

        const { stories } = yield* list({ subject: BRUNO_CTX, audience: Audience.Caller() });

        expect(Array.map(stories, (story) => [story.storyId, story.waitingOn])).toStrictEqual([
          ["vendor", ["Fabia Becaus", "Dana Scully", "Eve Moneypenny (probably)"]],
          ["moved-on", []],
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "finds a conversation's stories only when the audience can read that conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* seedStories(VISIBILITY_WORLD);
        yield* seedStories([{ id: "unrelated" }, { id: "removed" }]);

        const postId = yield* seedPost({ teamId: PRIVATE_CIRCLE_ID });
        const source = (storyId: string, state: "active" | "removed") => ({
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

        yield* db.storySource.createMany({
          data: [
            source("workspace", "active"),
            source("private-circle", "active"),
            source("removed", "removed"),
          ],
        });

        const byConversation = (subject: typeof BRUNO_CTX) =>
          listedIds({
            subject,
            audience: Audience.Caller(),
            parameters: { conversationId: postId },
          });

        expect(yield* byConversation(BRUNO_CTX)).toEqual(["private-circle", "workspace"]);
        expect(yield* byConversation(AUSTIN_CTX)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "rejects a cursor from outside the readable selection",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedStories(VISIBILITY_WORLD);

        const error = yield* list({
          subject: AUSTIN_CTX,
          audience: Audience.Caller(),
          parameters: { cursor: "private-circle" },
        }).pipe(Effect.flip);

        expect(error._tag).toBe("InvalidGetStoriesCursorError");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
