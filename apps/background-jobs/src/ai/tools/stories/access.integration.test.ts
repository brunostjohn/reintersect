import type { Prisma } from "@reintersect/database";
import type { StoryGate } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  agentChatStoryGate,
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
} from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { AUSTIN_CTX, BRUNO_CTX, createAllDbsLayer, seedPost } from "@reintersect/zero/test";
import { Array, Effect, HashMap, HashSet, Option, Order } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { loadCircleReaders, readersOfGates } from "#stories/access/readers";
import {
  ACCESS_TEST_TIMEOUT,
  CONNECTED_CIRCLE_ID,
  EVERYONE_PRIVATE_CIRCLE_ID,
  EXTERNAL_CIRCLE_ID,
  PRIVATE_CHAT_ID,
  PRIVATE_CIRCLE_ID,
  SOLO_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { readableStoriesWhere, storyGatesFor } from "./access";

const STORY_ID = "tool-access-story";

const CONNECTED_SHARE_CHAT_ID = "tool-access-chat-connected-share";

const EXTERNAL_SHARE_CHAT_ID = "tool-access-chat-external-share";

const CONNECTED_ASK_CHAT_ID = "tool-access-chat-connected-ask";

const GATES = {
  privateCircle: circleStoryGate(PRIVATE_CIRCLE_ID),
  soloCircle: circleStoryGate(SOLO_CIRCLE_ID),
  connectedCircle: circleStoryGate(CONNECTED_CIRCLE_ID),
  pair: pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID),
  member: memberStoryGate(BRUNO_MEMBER_ID),
  agentChat: agentChatStoryGate(PRIVATE_CHAT_ID),
} satisfies Record<string, StoryGate>;

type GateName = keyof typeof GATES;

const circleAudience = (circleId: string) =>
  Audience.Circle({
    circleId,
    allowedCircleIds: [circleId],
    sourcePostId: "source-post",
    sourceReplyId: Option.none(),
  });

const pairAudience = (left: string, right: string) =>
  Audience.Pair({ memberIds: [left, right], allowedCircleIds: [], sourceMessageId: "source-dm" });

interface ToolReader {
  readonly subject: typeof BRUNO_CTX;
  readonly audience: Audience;
}

interface AudienceCase extends ToolReader {
  readonly name: string;
  readonly passing: ReadonlyArray<GateName>;
}

const BRUNO_ALONE: ToolReader = { subject: BRUNO_CTX, audience: Audience.Caller() };

const CASES: ReadonlyArray<AudienceCase> = [
  {
    name: "Bruno alone",
    subject: BRUNO_CTX,
    audience: Audience.Caller(),
    passing: ["privateCircle", "soloCircle", "connectedCircle", "pair", "member", "agentChat"],
  },
  { name: "Austin alone", subject: AUSTIN_CTX, audience: Audience.Caller(), passing: [] },
  {
    name: "Bruno and Fabia",
    subject: BRUNO_CTX,
    audience: pairAudience(BRUNO_MEMBER_ID, FABIA_MEMBER_ID),
    passing: ["privateCircle", "connectedCircle", "pair", "agentChat"],
  },
  {
    name: "Bruno and Austin",
    subject: BRUNO_CTX,
    audience: pairAudience(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID),
    passing: [],
  },
  {
    name: "the Bruno and Fabia circle",
    subject: BRUNO_CTX,
    audience: circleAudience(PRIVATE_CIRCLE_ID),
    passing: ["privateCircle", "connectedCircle", "pair", "agentChat"],
  },
  {
    name: "the circle Austin is in too",
    subject: BRUNO_CTX,
    audience: circleAudience(EVERYONE_PRIVATE_CIRCLE_ID),
    passing: [],
  },
];

const sortedGates = (names: ReadonlyArray<GateName>) =>
  Array.sort(
    Array.map(names, (name) => GATES[name]),
    Order.string,
  );

const seedGatedStory = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedAccessWorld;
  yield* db.story.create({
    data: {
      id: STORY_ID,
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      createdByKind: "agent",
      title: "Launch",
    },
  });
  yield* db.storyDoc.create({
    data: {
      storyId: STORY_ID,
      secretSalt: "salt",
      lensVersion: 1,
      schemaFingerprint: "test",
      gates: { create: Array.map(Object.values(GATES), (gate) => ({ gate })) },
    },
  });
});

const gatesFor = ({ subject, audience }: ToolReader) =>
  storyGatesFor(STORY_ID).pipe(
    Effect.provideService(CurrentUser, subject),
    Effect.provideService(ToolAudience, audience),
  );

const seedBrunoChat = (
  id: string,
  data: Partial<Prisma.MemberAgentConversationUncheckedCreateInput>,
) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberAgentConversation.create({
      data: { id, memberId: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID, ...data },
    }),
  );

const readsInChat = (conversationId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const readable = yield* readableStoriesWhere;
    const stories = yield* db.story.findMany({
      where: { AND: [readable, { id: STORY_ID }] },
      select: { id: true },
    });
    const gates = yield* storyGatesFor(STORY_ID);

    return { stories: Array.map(stories, ({ id }) => id), gates };
  }).pipe(
    Effect.provideService(CurrentUser, BRUNO_CTX),
    Effect.provideService(ToolAudience, Audience.Caller()),
    Effect.provideService(AgentConversationContext, {
      conversationId,
      memory: { privateConversation: true, connectedCircle: false },
    } as never),
  );

const membersOf = ({ subject, audience }: ToolReader) =>
  Audience.$match(audience, {
    Caller: () => Effect.succeed([subject.memberId]),
    Pair: ({ memberIds }) => Effect.succeed([...memberIds]),
    Circle: ({ circleId }) =>
      Effect.map(
        loadCircleReaders({ organizationId: REINTERSECT_ORG_ID, teamIds: [circleId] }),
        (readers) =>
          Array.fromIterable(
            Option.getOrElse(HashMap.get(readers, circleId), () => HashSet.empty<string>()),
          ),
      ),
  });

describe("storyGatesFor", () => {
  it.effect(
    "returns exactly the story's gates every member of the tool audience passes",
    () =>
      Effect.gen(function* () {
        yield* seedGatedStory;

        yield* Effect.forEach(CASES, (testCase) =>
          Effect.map(gatesFor(testCase), (gates) =>
            expect({ audience: testCase.name, gates }).toEqual({
              audience: testCase.name,
              gates: sortedGates(testCase.passing),
            }),
          ),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "never returns a gate some member of the audience fails",
    () =>
      Effect.gen(function* () {
        yield* seedGatedStory;

        yield* Effect.forEach(CASES, (testCase) =>
          Effect.gen(function* () {
            const gates = yield* gatesFor(testCase);
            const members = yield* membersOf(testCase);
            const readers = yield* readersOfGates({ organizationId: REINTERSECT_ORG_ID, gates });

            const failing = Array.filter(gates, (gate) =>
              Array.some(
                members,
                (memberId) =>
                  !Option.exists(HashMap.get(readers, gate), (gateReaders) =>
                    HashSet.has(gateReaders, memberId),
                  ),
              ),
            );

            expect({ audience: testCase.name, failing }).toEqual({
              audience: testCase.name,
              failing: [],
            });
          }),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps only the circle's own gate in a circle shared with another workspace or Slack",
    () =>
      Effect.gen(function* () {
        yield* seedGatedStory;

        const connected = { subject: BRUNO_CTX, audience: circleAudience(CONNECTED_CIRCLE_ID) };
        const sealed = yield* gatesFor(connected);
        const shared = yield* gatesFor(connected).pipe(
          Effect.provideService(AgentConversationContext, {
            memory: { connectedCircle: true },
          } as never),
        );

        expect(sealed).toEqual(
          sortedGates(["privateCircle", "connectedCircle", "pair", "agentChat"]),
        );
        expect(shared).toEqual([GATES.connectedCircle]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "returns no gates for a story with no private parts",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* db.story.create({
          data: {
            id: STORY_ID,
            organizationId: REINTERSECT_ORG_ID,
            audienceKind: "workspace",
            createdByKind: "agent",
            title: "Launch",
          },
        });

        expect(yield* gatesFor(BRUNO_ALONE)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});

describe("a caller's agent chat", () => {
  it.effect(
    "reads no stories or gates once the chat is started from or shared to a connected or external circle",
    () =>
      Effect.gen(function* () {
        yield* seedGatedStory;

        const connectedPostId = yield* seedPost({ teamId: CONNECTED_CIRCLE_ID });

        yield* seedBrunoChat(CONNECTED_SHARE_CHAT_ID, {
          sharedWithCircles: { create: { teamId: CONNECTED_CIRCLE_ID, permission: "read" } },
        });
        yield* seedBrunoChat(EXTERNAL_SHARE_CHAT_ID, {
          sharedWithCircles: { create: { teamId: EXTERNAL_CIRCLE_ID, permission: "readWrite" } },
        });
        yield* seedBrunoChat(CONNECTED_ASK_CHAT_ID, { initiatedFromPostId: connectedPostId });

        const alone = yield* gatesFor(BRUNO_ALONE);

        expect(alone).not.toEqual([]);
        expect(yield* readsInChat(PRIVATE_CHAT_ID)).toEqual({ stories: [STORY_ID], gates: alone });

        yield* Effect.forEach(
          [CONNECTED_SHARE_CHAT_ID, EXTERNAL_SHARE_CHAT_ID, CONNECTED_ASK_CHAT_ID],
          (chatId) =>
            Effect.map(readsInChat(chatId), (reads) =>
              expect({ chatId, ...reads }).toEqual({ chatId, stories: [], gates: [] }),
            ),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
