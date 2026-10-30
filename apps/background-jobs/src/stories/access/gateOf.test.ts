import type { UnitGates } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { ensureTeamHeadMany } from "@reintersect/database/turnState";
import {
  agentChatStoryGate,
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  StoryAudience,
} from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, HashMap, HashSet, Option } from "effect";
import { circleSealed, filterCovered } from "./covers.ts";
import {
  gateOfAgentChat,
  gateOfCall,
  gateOfCodingSession,
  gateOfConversation,
  gateOfDmWindow,
  loadAgentChatGates,
  loadCallGates,
  loadConversationGates,
  loadUngatedCircleIds,
} from "./gateOf.ts";
import {
  ACCESS_TEST_TIMEOUT,
  CIRCLE_CHAT_ID,
  CONNECTED_CIRCLE_ID,
  DELETED_CHAT_ID,
  EMPTY_SHARE_CHAT_ID,
  EXTERNAL_CIRCLE_ID,
  PRIVATE_CHAT_ID,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CHAT_ID,
  PUBLIC_CIRCLE_ID,
  PUBLIC_POSTS_CIRCLE_ID,
  seedAccessWorld,
  TIE_A_CIRCLE_ID,
  TIED_CHAT_ID,
} from "./testFixtures.ts";
import { CallPlace } from "./types.ts";

const UNGATED = HashSet.make("public");

describe("gateOfConversation", () => {
  it("leaves a conversation in an ungated circle ungated", () => {
    expect(gateOfConversation({ teamId: "public" }, UNGATED)).toEqual(Option.none());
  });

  it("gates any other conversation to its circle", () => {
    expect(gateOfConversation({ teamId: "private" }, UNGATED)).toEqual(
      Option.some(circleStoryGate("private")),
    );
  });
});

describe("gateOfCall", () => {
  it("follows the circle rule for a call in a circle", () => {
    expect(gateOfCall(CallPlace.Circle({ teamId: "public" }), UNGATED)).toEqual(Option.none());
    expect(gateOfCall(CallPlace.Circle({ teamId: "private" }), UNGATED)).toEqual(
      Option.some(circleStoryGate("private")),
    );
  });

  it("gates a direct message call to its pair, and a call with yourself to you", () => {
    expect(gateOfCall(CallPlace.Pair({ memberAId: "b", memberBId: "a" }), UNGATED)).toEqual(
      Option.some(pairStoryGate("a", "b")),
    );
    expect(gateOfCall(CallPlace.Pair({ memberAId: "a", memberBId: "a" }), UNGATED)).toEqual(
      Option.some(memberStoryGate("a")),
    );
  });
});

describe("gateOfDmWindow and gateOfCodingSession", () => {
  it("gates a direct message window to its pair in id order", () => {
    expect(gateOfDmWindow({ memberAId: "b", memberBId: "a" })).toEqual(
      Option.some(pairStoryGate("a", "b")),
    );
  });

  it("gates a window with yourself to you", () => {
    expect(gateOfDmWindow({ memberAId: "a", memberBId: "a" })).toEqual(
      Option.some(memberStoryGate("a")),
    );
  });

  it("gates a coding session to its owner", () => {
    expect(gateOfCodingSession({ memberId: "a" })).toEqual(Option.some(memberStoryGate("a")));
  });
});

describe("gateOfAgentChat", () => {
  const chat = (shares: ReadonlyArray<readonly [string, number]>) => ({
    agentConversationId: "chat",
    shares: Array.map(shares, ([teamId, activeMemberCount]) => ({ teamId, activeMemberCount })),
  });

  it("leaves a chat shared to an ungated circle ungated", () => {
    expect(
      gateOfAgentChat(
        chat([
          ["private", 9],
          ["public", 0],
        ]),
        UNGATED,
      ),
    ).toEqual(Option.none());
  });

  it("gates a chat to the shared circle with the most active members", () => {
    expect(
      gateOfAgentChat(
        chat([
          ["small", 2],
          ["wide", 5],
          ["mid", 3],
        ]),
        UNGATED,
      ),
    ).toEqual(Option.some(circleStoryGate("wide")));
  });

  it("breaks a tie between shared circles by the lowest id", () => {
    expect(
      gateOfAgentChat(
        chat([
          ["team-b", 3],
          ["team-a", 3],
        ]),
        UNGATED,
      ),
    ).toEqual(Option.some(circleStoryGate("team-a")));
  });

  it("gates a chat with no share to a circle anyone is active in to the chat", () => {
    expect(gateOfAgentChat(chat([]), UNGATED)).toEqual(Option.some(agentChatStoryGate("chat")));
    expect(gateOfAgentChat(chat([["emptied", 0]]), UNGATED)).toEqual(
      Option.some(agentChatStoryGate("chat")),
    );
  });
});

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const postIdIn = (teamId: string) => `${teamId}-post`;

const POST_CIRCLES = [
  PUBLIC_CIRCLE_ID,
  PUBLIC_POSTS_CIRCLE_ID,
  PRIVATE_CIRCLE_ID,
  EXTERNAL_CIRCLE_ID,
  CONNECTED_CIRCLE_ID,
];

const seedPosts = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.createMany({
    data: Array.map(POST_CIRCLES, (teamId) => ({
      id: postIdIn(teamId),
      authorId: BRUNO_MEMBER_ID,
      teamId,
      title: doc("Launch plan"),
      content: doc("Where the launch plan stands"),
    })),
  });
});

interface SeedCallOptions {
  readonly id: string;
  readonly teamId?: string;
  readonly postId?: string;
  readonly dmMemberAId?: string;
  readonly dmMemberBId?: string;
}

const seedCall = Effect.fn("test.storiesAccess.seedCall")(function* ({
  id,
  ...placement
}: SeedCallOptions) {
  const db = yield* PrismaService;

  yield* db.call.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      createdById: AUSTIN_MEMBER_ID,
      shareToken: `${id}-share`,
      roomName: `call_${id}`,
      ...placement,
    },
  });
});

const gateIn = (gates: UnitGates, id: string) => HashMap.get(gates, id);

const PRIVATE_POSTS_CIRCLE_ID = "stories-access-private-posts";

const EXTERNAL_POSTS_CIRCLE_ID = "stories-access-external-posts";

const CONNECTED_POSTS_CIRCLE_ID = "stories-access-connected-posts";

const GATED_POSTS_CIRCLES = [
  { id: PRIVATE_POSTS_CIRCLE_ID, visibility: "private", external: false },
  { id: EXTERNAL_POSTS_CIRCLE_ID, visibility: "public", external: true },
  { id: CONNECTED_POSTS_CIRCLE_ID, visibility: "public", external: false },
] as const;

const seedGatedPostsCircles = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.createMany({
    data: Array.map(GATED_POSTS_CIRCLES, ({ id, visibility, external }) => ({
      id,
      emoji: "🧪",
      name: id,
      slug: id,
      orgId: REINTERSECT_ORG_ID,
      visibility,
      external,
      kind: "posts" as const,
    })),
  });
  yield* ensureTeamHeadMany(Array.map(GATED_POSTS_CIRCLES, ({ id }) => id));
  yield* db.teamMessageBoardPost.createMany({
    data: Array.map(GATED_POSTS_CIRCLES, ({ id }) => ({
      id: postIdIn(id),
      authorId: BRUNO_MEMBER_ID,
      teamId: id,
      title: doc("Pricing notes"),
      content: doc("Where the pricing notes stand"),
    })),
  });

  const connection = yield* db.teamConnection.create({ data: { status: "active" } });
  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "slack",
      role: "peer",
      status: "active",
      displayName: "Slack",
      teamId: CONNECTED_POSTS_CIRCLE_ID,
    },
  });
});

describe("gate loaders", () => {
  it.effect(
    "leaves a public posts circle's conversations ungated and keeps private, external and connected posts circles gated",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedPosts;
        yield* seedGatedPostsCircles;

        const ungated = yield* loadUngatedCircleIds({
          organizationId: REINTERSECT_ORG_ID,
          teamIds: [PUBLIC_POSTS_CIRCLE_ID, ...Array.map(GATED_POSTS_CIRCLES, ({ id }) => id)],
        });
        const gates = yield* loadConversationGates({
          organizationId: REINTERSECT_ORG_ID,
          ids: [
            postIdIn(PUBLIC_POSTS_CIRCLE_ID),
            ...Array.map(GATED_POSTS_CIRCLES, ({ id }) => postIdIn(id)),
          ],
        });
        const workspaceCovered = yield* filterCovered({
          organizationId: REINTERSECT_ORG_ID,
          audience: StoryAudience.Workspace(),
          gates: Array.fromIterable(HashMap.values(gates)),
        });

        expect(Array.fromIterable(ungated)).toStrictEqual([PUBLIC_POSTS_CIRCLE_ID]);
        expect(gateIn(gates, postIdIn(PUBLIC_POSTS_CIRCLE_ID))).toEqual(Option.some(Option.none()));
        expect(
          Array.map(GATED_POSTS_CIRCLES, ({ id }) => gateIn(gates, postIdIn(id))),
        ).toStrictEqual(
          Array.map(GATED_POSTS_CIRCLES, ({ id }) => Option.some(Option.some(circleStoryGate(id)))),
        );
        expect(workspaceCovered).toStrictEqual([Option.none()]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "ungates a connected posts circle once its Connect peer stops receiving",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* seedGatedPostsCircles;
        yield* db.teamConnectionPeer.update({
          where: { teamId: CONNECTED_POSTS_CIRCLE_ID },
          data: { status: "disconnected" },
        });

        const gates = yield* loadConversationGates({
          organizationId: REINTERSECT_ORG_ID,
          ids: [postIdIn(CONNECTED_POSTS_CIRCLE_ID), postIdIn(EXTERNAL_POSTS_CIRCLE_ID)],
        });

        expect(gateIn(gates, postIdIn(CONNECTED_POSTS_CIRCLE_ID))).toEqual(
          Option.some(Option.none()),
        );
        expect(gateIn(gates, postIdIn(EXTERNAL_POSTS_CIRCLE_ID))).toEqual(
          Option.some(Option.some(circleStoryGate(EXTERNAL_POSTS_CIRCLE_ID))),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "gates conversations by their circle and leaves out ids outside the workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* seedPosts;

        const gates = yield* loadConversationGates({
          organizationId: REINTERSECT_ORG_ID,
          ids: [...Array.map(POST_CIRCLES, postIdIn), "stories-access-missing-post"],
        });

        expect(gateIn(gates, postIdIn(PUBLIC_CIRCLE_ID))).toEqual(Option.some(Option.none()));
        expect(gateIn(gates, postIdIn(PUBLIC_POSTS_CIRCLE_ID))).toEqual(Option.some(Option.none()));
        expect(gateIn(gates, postIdIn(PRIVATE_CIRCLE_ID))).toEqual(
          Option.some(Option.some(circleStoryGate(PRIVATE_CIRCLE_ID))),
        );
        expect(gateIn(gates, postIdIn(EXTERNAL_CIRCLE_ID))).toEqual(
          Option.some(Option.some(circleStoryGate(EXTERNAL_CIRCLE_ID))),
        );
        expect(gateIn(gates, postIdIn(CONNECTED_CIRCLE_ID))).toEqual(
          Option.some(Option.some(circleStoryGate(CONNECTED_CIRCLE_ID))),
        );
        expect(gateIn(gates, "stories-access-missing-post")).toEqual(Option.none());
        expect(
          HashMap.size(
            yield* loadConversationGates({
              organizationId: "another-workspace",
              ids: [postIdIn(PUBLIC_CIRCLE_ID)],
            }),
          ),
        ).toBe(0);

        yield* db.teamConnectionPeer.update({
          where: { teamId: CONNECTED_CIRCLE_ID },
          data: { status: "disconnected" },
        });

        const reconnected = yield* loadConversationGates({
          organizationId: REINTERSECT_ORG_ID,
          ids: [postIdIn(CONNECTED_CIRCLE_ID)],
        });

        expect(gateIn(reconnected, postIdIn(CONNECTED_CIRCLE_ID))).toEqual(
          Option.some(Option.none()),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "gates calls in a circle by the circle rule and direct message calls to their pair",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedPosts;
        yield* seedCall({
          id: "call-public",
          teamId: PUBLIC_CIRCLE_ID,
          postId: postIdIn(PUBLIC_CIRCLE_ID),
        });
        yield* seedCall({
          id: "call-private",
          teamId: PRIVATE_CIRCLE_ID,
          postId: postIdIn(PRIVATE_CIRCLE_ID),
        });
        yield* seedCall({
          id: "call-dm",
          dmMemberAId: BRUNO_MEMBER_ID,
          dmMemberBId: FABIA_MEMBER_ID,
        });

        const ids = ["call-public", "call-private", "call-dm", "stories-access-missing-call"];
        const gates = yield* loadCallGates({ organizationId: REINTERSECT_ORG_ID, ids });

        expect(gateIn(gates, "call-public")).toEqual(Option.some(Option.none()));
        expect(gateIn(gates, "call-private")).toEqual(
          Option.some(Option.some(circleStoryGate(PRIVATE_CIRCLE_ID))),
        );
        expect(gateIn(gates, "call-dm")).toEqual(
          Option.some(Option.some(pairStoryGate(FABIA_MEMBER_ID, BRUNO_MEMBER_ID))),
        );
        expect(gateIn(gates, "stories-access-missing-call")).toEqual(Option.none());
        expect(
          HashMap.size(yield* loadCallGates({ organizationId: "another-workspace", ids })),
        ).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "gates agent chats by their widest shared circle and skips deleted chats",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const gates = yield* loadAgentChatGates({
          organizationId: REINTERSECT_ORG_ID,
          ids: [
            PRIVATE_CHAT_ID,
            CIRCLE_CHAT_ID,
            PUBLIC_CHAT_ID,
            TIED_CHAT_ID,
            EMPTY_SHARE_CHAT_ID,
            DELETED_CHAT_ID,
          ],
        });

        expect(gateIn(gates, PRIVATE_CHAT_ID)).toEqual(
          Option.some(Option.some(agentChatStoryGate(PRIVATE_CHAT_ID))),
        );
        expect(gateIn(gates, CIRCLE_CHAT_ID)).toEqual(
          Option.some(Option.some(circleStoryGate(PRIVATE_CIRCLE_ID))),
        );
        expect(gateIn(gates, PUBLIC_CHAT_ID)).toEqual(Option.some(Option.none()));
        expect(gateIn(gates, TIED_CHAT_ID)).toEqual(
          Option.some(Option.some(circleStoryGate(TIE_A_CIRCLE_ID))),
        );
        expect(gateIn(gates, EMPTY_SHARE_CHAT_ID)).toEqual(
          Option.some(Option.some(agentChatStoryGate(EMPTY_SHARE_CHAT_ID))),
        );
        expect(gateIn(gates, DELETED_CHAT_ID)).toEqual(Option.none());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "gates and seals a public circle that holds an imported Slack shared channel",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;

        const chatImport = yield* db.chatImport.create({
          data: { organizationId: REINTERSECT_ORG_ID, provider: "slack", source: "oauth" },
        });

        yield* Effect.forEach(
          [
            { teamId: PUBLIC_CIRCLE_ID, sharedWithTeamIds: ["T_PARTNER"] },
            { teamId: PUBLIC_POSTS_CIRCLE_ID, sharedWithTeamIds: [] },
          ],
          ({ teamId, sharedWithTeamIds }, position) =>
            db.chatImportGroup.create({
              data: {
                importId: chatImport.id,
                name: teamId,
                emoji: "🧪",
                position,
                confirmed: true,
                teamId,
                channels: {
                  create: {
                    importId: chatImport.id,
                    sourceChannelId: `C_${teamId}`,
                    name: teamId,
                    sharedWithTeamIds,
                  },
                },
              },
            }),
        );

        const ungated = yield* loadUngatedCircleIds({
          organizationId: REINTERSECT_ORG_ID,
          teamIds: [PUBLIC_CIRCLE_ID, PUBLIC_POSTS_CIRCLE_ID],
        });
        const sealed = yield* Effect.forEach([PUBLIC_CIRCLE_ID, PUBLIC_POSTS_CIRCLE_ID], (teamId) =>
          circleSealed({ organizationId: REINTERSECT_ORG_ID, teamId }),
        );
        const workspaceCovered = yield* filterCovered({
          organizationId: REINTERSECT_ORG_ID,
          audience: StoryAudience.Workspace(),
          gates: [Option.some(circleStoryGate(PUBLIC_CIRCLE_ID))],
        });

        expect(Array.fromIterable(ungated)).toStrictEqual([PUBLIC_POSTS_CIRCLE_ID]);
        expect(sealed).toStrictEqual([true, false]);
        expect(workspaceCovered).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
