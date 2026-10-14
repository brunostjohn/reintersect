import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Array, Duration, Effect } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  grantMemberShare,
  queryJoins,
  runZQL,
  seedConversation,
  seedDecision,
  validParagraphContent,
} from "#__test__/index";
import { sortedCallPair } from "#queries/calls";
import {
  DM_JOINT_DECISIONS_LIMIT,
  DM_SHARED_AGENT_CHATS_LIMIT,
  DM_WAITING_CONVERSATIONS_LIMIT,
  dmContextQueries,
} from "#queries/dmContext";

type PairCtx = typeof BRUNO_CTX;

type CallStatus = "scheduled" | "live" | "ended" | "cancelled";

const AT = Date.UTC(2026, 9, 11, 9);

const MINUTE = Duration.toMillis(Duration.minutes(1));

const HOUR = Duration.toMillis(Duration.hours(1));

const PAIR = [BRUNO_MEMBER_ID, FABIA_MEMBER_ID];

const ALL_HANDS_CALL = { teamId: ALL_HANDS_TEAM_ID, postId: ALL_HANDS_DISCUSSION_POST_ID };

const FRENS_CALL = { teamId: FRENS_TEAM_ID, postId: testPostId(0) };

const PAIR_DM_CALL = sortedCallPair(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);

const ALL_HANDS_PAIR_CALL = {
  scope: ALL_HANDS_CALL,
  createdById: AUSTIN_MEMBER_ID,
  participantIds: PAIR,
};

const ids = (rows: ReadonlyArray<{ readonly id: string }>) => Array.map(rows, ({ id }) => id);

interface MembershipOptions {
  readonly teamId: string;
  readonly memberId: string;
}

const disableMembership = Effect.fn("test.disableMembership")(function* ({
  teamId,
  memberId,
}: MembershipOptions) {
  const db = yield* PrismaService;

  yield* db.teamMember.update({
    where: { teamId_memberId: { teamId, memberId } },
    data: { disabled: true },
  });
});

interface SeedCardMember {
  readonly memberId: string;
  readonly waitingOn?: boolean;
}

interface SeedCardOptions {
  readonly teamId: string;
  readonly members: ReadonlyArray<SeedCardMember>;
  readonly lastMessageAt?: number;
}

const seedCard = Effect.fn("test.seedCard")(function* ({
  teamId,
  members,
  lastMessageAt = AT,
}: SeedCardOptions) {
  const db = yield* PrismaService;
  const postId = createId();

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      teamId,
      title: validParagraphContent,
      content: validParagraphContent,
      authorId: BRUNO_MEMBER_ID,
      fromChat: true,
    },
  });
  yield* db.conversationCard.create({
    data: {
      id: postId,
      teamId,
      titleText: `Conversation ${postId}`,
      lastMessageAt: new Date(lastMessageAt),
    },
  });
  yield* db.conversationMember.createMany({
    data: Array.map(members, ({ memberId, waitingOn = false }) => ({
      teamId,
      postId,
      memberId,
      participant: true,
      waitingOn,
    })),
  });

  return postId;
});

interface SeedCardDecisionOptions {
  readonly teamId: string;
  readonly memberIds: ReadonlyArray<string>;
  readonly createdAt?: number;
}

const seedCardDecision = Effect.fn("test.seedCardDecision")(function* ({
  teamId,
  memberIds,
  createdAt = AT,
}: SeedCardDecisionOptions) {
  const postId = yield* seedCard({
    teamId,
    members: Array.map(memberIds, (memberId) => ({ memberId })),
  });
  const decisionId = yield* seedDecision({
    postId,
    titleText: `Decision ${postId}`,
    createdAt: new Date(createdAt),
  });

  return { postId, decisionId };
});

interface GrantCircleShareOptions {
  readonly conversationId: string;
  readonly teamId: string;
}

const grantCircleShare = Effect.fn("test.grantCircleShare")(function* ({
  conversationId,
  teamId,
}: GrantCircleShareOptions) {
  const db = yield* PrismaService;

  yield* db.sharedCircleToMemberAgentConversation.create({
    data: { id: createId(), conversationId, teamId, permission: "readWrite" },
  });
});

interface CircleCallScope {
  readonly teamId: string;
  readonly postId: string;
}

interface DmCallScope {
  readonly dmMemberAId: string;
  readonly dmMemberBId: string;
}

interface SeedCallOptions {
  readonly scope: CircleCallScope | DmCallScope;
  readonly createdById: string;
  readonly participantIds: ReadonlyArray<string>;
  readonly status?: CallStatus;
  readonly scheduledFor?: number;
  readonly createdAt?: number;
}

const seedCall = Effect.fn("test.seedCall")(function* ({
  scope,
  createdById,
  participantIds,
  status = "scheduled",
  scheduledFor,
  createdAt = AT,
}: SeedCallOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.call.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      ...scope,
      createdById,
      status,
      scheduledFor: scheduledFor === undefined ? null : new Date(scheduledFor),
      createdAt: new Date(createdAt),
      shareToken: id,
      roomName: `call_${id}`,
      participants: {
        create: Array.map(participantIds, (memberId) => ({
          kind: "member" as const,
          identity: `member:${memberId}`,
          memberId,
          invitedAt: new Date(AT),
        })),
      },
    },
  });

  return id;
});

const sharedCircles = (ctx: PairCtx, partnerId: string) =>
  runZQL(dmContextQueries.sharedCircles.fn({ args: { partnerId }, ctx }));

const sharedCircleIds = (ctx: PairCtx, partnerId: string) =>
  sharedCircles(ctx, partnerId).pipe(Effect.map(ids));

const waitingConversations = (ctx: PairCtx, partnerId: string) =>
  runZQL(dmContextQueries.waitingConversations.fn({ args: { partnerId }, ctx }));

const waitingIds = (ctx: PairCtx, partnerId: string) =>
  waitingConversations(ctx, partnerId).pipe(Effect.map(ids));

const jointDecisions = (ctx: PairCtx, partnerId: string) =>
  runZQL(dmContextQueries.jointDecisions.fn({ args: { partnerId }, ctx }));

const jointDecisionIds = (ctx: PairCtx, partnerId: string) =>
  jointDecisions(ctx, partnerId).pipe(Effect.map(ids));

const sharedAgentChats = (ctx: PairCtx, partnerId: string) =>
  runZQL(dmContextQueries.sharedAgentChats.fn({ args: { partnerId }, ctx }));

const sharedAgentChatIds = (ctx: PairCtx, partnerId: string) =>
  sharedAgentChats(ctx, partnerId).pipe(Effect.map(ids));

const withoutSeededShares = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.sharedMemberToMemberAgentConversation.deleteMany({});
  yield* db.sharedCircleToMemberAgentConversation.deleteMany({});
});

const nextCall = (ctx: PairCtx, partnerId: string) =>
  runZQL(dmContextQueries.nextCall.fn({ args: { partnerId, nowMs: AT }, ctx }));

const nextCallId = (ctx: PairCtx, partnerId: string) =>
  nextCall(ctx, partnerId).pipe(Effect.map((call) => call?.id));

describe("[zero.queries] dmContext shared circles", () => {
  it.effect(
    "returns the circles both people are in by name and never one only one of them is in",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        expect(yield* sharedCircleIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual([ALL_HANDS_TEAM_ID]);
        expect(yield* sharedCircleIds(FABIA_CTX, BRUNO_MEMBER_ID)).toEqual([ALL_HANDS_TEAM_ID]);
        expect(yield* sharedCircleIds(BRUNO_CTX, AUSTIN_MEMBER_ID)).toEqual([
          ALL_HANDS_TEAM_ID,
          FRENS_TEAM_ID,
        ]);
        expect(yield* sharedCircleIds(AUSTIN_CTX, BRUNO_MEMBER_ID)).toEqual([
          ALL_HANDS_TEAM_ID,
          FRENS_TEAM_ID,
        ]);
        expect(yield* sharedCircleIds(FABIA_CTX, AUSTIN_MEMBER_ID)).toEqual([ALL_HANDS_TEAM_ID]);
        expect(yield* sharedCircleIds(AUSTIN_CTX, FABIA_MEMBER_ID)).toEqual([ALL_HANDS_TEAM_ID]);

        yield* db.team.update({ where: { id: FRENS_TEAM_ID }, data: { name: "Aardvarks" } });

        expect(yield* sharedCircleIds(BRUNO_CTX, AUSTIN_MEMBER_ID)).toEqual([
          FRENS_TEAM_ID,
          ALL_HANDS_TEAM_ID,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "drops a circle when either membership is disabled and everything when a member is deactivated",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* disableMembership({ teamId: FRENS_TEAM_ID, memberId: AUSTIN_MEMBER_ID });

        expect(yield* sharedCircleIds(BRUNO_CTX, AUSTIN_MEMBER_ID)).toEqual([ALL_HANDS_TEAM_ID]);
        expect(yield* sharedCircleIds(AUSTIN_CTX, BRUNO_MEMBER_ID)).toEqual([ALL_HANDS_TEAM_ID]);

        yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });

        expect(yield* sharedCircleIds(BRUNO_CTX, AUSTIN_MEMBER_ID)).toEqual([]);
        expect(yield* sharedCircleIds(AUSTIN_CTX, BRUNO_MEMBER_ID)).toEqual([]);
        expect(yield* sharedCircleIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual([ALL_HANDS_TEAM_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "carries the connect peer of a connected circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const connection = yield* db.teamConnection.create({ data: { status: "active" } });
        const peer = yield* db.teamConnectionPeer.create({
          data: {
            connectionId: connection.id,
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: ALL_HANDS_TEAM_ID,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
          },
        });

        const circles = yield* sharedCircles(BRUNO_CTX, AUSTIN_MEMBER_ID);

        expect(Array.map(circles, ({ id, connectPeer }) => [id, connectPeer?.id])).toEqual([
          [ALL_HANDS_TEAM_ID, peer.id],
          [FRENS_TEAM_ID, undefined],
        ]);
        expect(circles[0]?.connectPeer?.connection).toMatchObject({
          id: connection.id,
          peers: [{ id: peer.id }],
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps to the caller's workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });
        const sandboxCtx = {
          memberId: sandboxMember.id,
          orgId: SANDBOX_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        yield* db.teamMember.create({
          data: { teamId: ALL_HANDS_TEAM_ID, memberId: sandboxMember.id, role: "member" },
        });

        expect(yield* sharedCircleIds(sandboxCtx, FABIA_MEMBER_ID)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("[zero.queries] dmContext waiting conversations", () => {
  it("starts from the pair's waiting rows instead of every card in the shared circles", () => {
    const joins = queryJoins(
      dmContextQueries.waitingConversations.fn({
        args: { partnerId: FABIA_MEMBER_ID },
        ctx: BRUNO_CTX,
      }),
    );

    expect(joins.find(({ path }) => path === "conversationCard>members")).toMatchObject({
      flip: true,
    });
    expect(joins.find(({ path }) => path === "conversationCard>team")).toMatchObject({
      flip: undefined,
    });
  });

  it.effect(
    "returns a shared-circle conversation waiting on the partner with only the pair's waiting rows",
    () =>
      Effect.gen(function* () {
        const waitingOnFabia = yield* seedCard({
          teamId: ALL_HANDS_TEAM_ID,
          members: [
            { memberId: BRUNO_MEMBER_ID },
            { memberId: FABIA_MEMBER_ID, waitingOn: true },
            { memberId: AUSTIN_MEMBER_ID, waitingOn: true },
          ],
        });

        const forFabia = yield* waitingConversations(BRUNO_CTX, FABIA_MEMBER_ID);
        const forAustin = yield* waitingConversations(BRUNO_CTX, AUSTIN_MEMBER_ID);

        expect(ids(forFabia)).toEqual([waitingOnFabia]);
        expect(forFabia[0]?.team?.id).toBe(ALL_HANDS_TEAM_ID);
        expect(forFabia[0]?.members).toMatchObject([
          {
            memberId: FABIA_MEMBER_ID,
            waitingOn: true,
            member: { id: FABIA_MEMBER_ID, user: { id: FABIA_USER_ID } },
          },
        ]);
        expect(yield* waitingIds(FABIA_CTX, BRUNO_MEMBER_ID)).toEqual([waitingOnFabia]);
        expect(ids(forAustin)).toEqual([waitingOnFabia]);
        expect(Array.map(forAustin[0]?.members ?? [], ({ memberId }) => memberId)).toEqual([
          AUSTIN_MEMBER_ID,
        ]);

        yield* disableMembership({ teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID });

        expect(yield* waitingIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "hides a conversation in a circle only one of them is in",
    () =>
      Effect.gen(function* () {
        const waitingOnBruno = yield* seedCard({
          teamId: FRENS_TEAM_ID,
          members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: true }, { memberId: AUSTIN_MEMBER_ID }],
        });

        expect(yield* waitingIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual([]);
        expect(yield* waitingIds(FABIA_CTX, BRUNO_MEMBER_ID)).toEqual([]);
        expect(yield* waitingIds(FABIA_CTX, AUSTIN_MEMBER_ID)).toEqual([]);
        expect(yield* waitingIds(BRUNO_CTX, AUSTIN_MEMBER_ID)).toEqual([waitingOnBruno]);
        expect(yield* waitingIds(AUSTIN_CTX, BRUNO_MEMBER_ID)).toEqual([waitingOnBruno]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "ignores a conversation that waits on someone else",
    () =>
      Effect.gen(function* () {
        const waitingOnAustin = yield* seedCard({
          teamId: ALL_HANDS_TEAM_ID,
          members: [
            { memberId: BRUNO_MEMBER_ID },
            { memberId: FABIA_MEMBER_ID },
            { memberId: AUSTIN_MEMBER_ID, waitingOn: true },
          ],
        });

        expect(yield* waitingIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual([]);
        expect(yield* waitingIds(FABIA_CTX, BRUNO_MEMBER_ID)).toEqual([]);
        expect(yield* waitingIds(BRUNO_CTX, AUSTIN_MEMBER_ID)).toEqual([waitingOnAustin]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "orders by newest message first and stops at the limit",
    () =>
      Effect.gen(function* () {
        const conversations = yield* Effect.forEach(
          Array.makeBy(DM_WAITING_CONVERSATIONS_LIMIT + 1, (index) => AT + index * MINUTE),
          (lastMessageAt) =>
            seedCard({
              teamId: ALL_HANDS_TEAM_ID,
              lastMessageAt,
              members: [{ memberId: FABIA_MEMBER_ID, waitingOn: true }],
            }),
        );

        expect(yield* waitingIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual(
          Array.take(Array.reverse(conversations), DM_WAITING_CONVERSATIONS_LIMIT),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("[zero.queries] dmContext joint decisions", () => {
  it.effect(
    "returns the current decision of a shared-circle conversation both are members of",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { postId, decisionId } = yield* seedCardDecision({
          teamId: ALL_HANDS_TEAM_ID,
          memberIds: PAIR,
        });
        yield* db.teamMessageBoardPostDecision.update({
          where: { id: decisionId },
          data: { resolvedById: FABIA_MEMBER_ID },
        });

        expect(yield* jointDecisions(BRUNO_CTX, FABIA_MEMBER_ID)).toMatchObject([
          {
            id: decisionId,
            postId,
            currentForPost: { id: postId, team: { id: ALL_HANDS_TEAM_ID } },
            resolvedBy: { id: FABIA_MEMBER_ID, user: { id: FABIA_USER_ID } },
          },
        ]);
        expect(yield* jointDecisionIds(FABIA_CTX, BRUNO_MEMBER_ID)).toEqual([decisionId]);
        expect(yield* jointDecisionIds(BRUNO_CTX, AUSTIN_MEMBER_ID)).toEqual([]);
        expect(yield* jointDecisionIds(AUSTIN_CTX, FABIA_MEMBER_ID)).toEqual([]);

        yield* disableMembership({ teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID });

        expect(yield* jointDecisionIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves out a conversation only one of them is a member of",
    () =>
      Effect.gen(function* () {
        const withAustin = yield* seedCardDecision({
          teamId: ALL_HANDS_TEAM_ID,
          memberIds: [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID],
        });
        yield* seedCardDecision({
          teamId: ALL_HANDS_TEAM_ID,
          memberIds: [FABIA_MEMBER_ID],
        });

        expect(yield* jointDecisionIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual([]);
        expect(yield* jointDecisionIds(FABIA_CTX, BRUNO_MEMBER_ID)).toEqual([]);
        expect(yield* jointDecisionIds(BRUNO_CTX, AUSTIN_MEMBER_ID)).toEqual([
          withAustin.decisionId,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves out a superseded decision and a conversation with no current decision",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { postId } = yield* seedCardDecision({ teamId: ALL_HANDS_TEAM_ID, memberIds: PAIR });
        const currentId = yield* seedDecision({
          postId,
          titleText: "Revised decision",
          createdAt: new Date(AT + HOUR),
        });

        expect(yield* jointDecisionIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual([currentId]);
        expect(yield* jointDecisionIds(FABIA_CTX, BRUNO_MEMBER_ID)).toEqual([currentId]);

        yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: { currentDecisionId: null },
        });

        expect(yield* jointDecisionIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves out a decision in a circle only one of them is in",
    () =>
      Effect.gen(function* () {
        const { decisionId } = yield* seedCardDecision({
          teamId: FRENS_TEAM_ID,
          memberIds: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID, AUSTIN_MEMBER_ID],
        });

        expect(yield* jointDecisionIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual([]);
        expect(yield* jointDecisionIds(FABIA_CTX, BRUNO_MEMBER_ID)).toEqual([]);
        expect(yield* jointDecisionIds(FABIA_CTX, AUSTIN_MEMBER_ID)).toEqual([]);
        expect(yield* jointDecisionIds(BRUNO_CTX, AUSTIN_MEMBER_ID)).toEqual([decisionId]);
        expect(yield* jointDecisionIds(AUSTIN_CTX, BRUNO_MEMBER_ID)).toEqual([decisionId]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "orders newest first and stops at the limit",
    () =>
      Effect.gen(function* () {
        const decisions = yield* Effect.forEach(
          Array.makeBy(DM_JOINT_DECISIONS_LIMIT + 1, (index) => AT + index * MINUTE),
          (createdAt) =>
            seedCardDecision({ teamId: ALL_HANDS_TEAM_ID, memberIds: PAIR, createdAt }).pipe(
              Effect.map(({ decisionId }) => decisionId),
            ),
        );

        expect(yield* jointDecisionIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual(
          Array.take(Array.reverse(decisions), DM_JOINT_DECISIONS_LIMIT),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("[zero.queries] dmContext shared agent chats", () => {
  it("checks both people's grants from the two owners' own chats", () => {
    const joins = queryJoins(
      dmContextQueries.sharedAgentChats.fn({
        args: { partnerId: FABIA_MEMBER_ID },
        ctx: BRUNO_CTX,
      }),
    );
    const shareJoins = joins.filter(({ path, scalar }) => path.includes(">shared") && !scalar);

    expect(shareJoins).toHaveLength(8);
    expect(shareJoins.every(({ flip }) => flip === false)).toBe(true);
  });

  it.effect(
    "returns a chat one of them owns and shared with the other, from both sides",
    () =>
      Effect.gen(function* () {
        yield* withoutSeededShares;

        const shared = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: new Date(AT),
        });
        yield* grantMemberShare({
          conversationId: shared,
          memberId: FABIA_MEMBER_ID,
          permission: "read",
        });
        yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: new Date(AT + MINUTE),
        });

        expect(yield* sharedAgentChats(BRUNO_CTX, FABIA_MEMBER_ID)).toMatchObject([
          {
            id: shared,
            memberId: BRUNO_MEMBER_ID,
            member: { id: BRUNO_MEMBER_ID, user: { id: BRUNO_USER_ID } },
          },
        ]);
        expect(yield* sharedAgentChatIds(FABIA_CTX, BRUNO_MEMBER_ID)).toEqual([shared]);
        expect(yield* sharedAgentChatIds(BRUNO_CTX, AUSTIN_MEMBER_ID)).toEqual([]);
        expect(yield* sharedAgentChatIds(AUSTIN_CTX, BRUNO_MEMBER_ID)).toEqual([]);
        expect(yield* sharedAgentChatIds(AUSTIN_CTX, FABIA_MEMBER_ID)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "returns a circle-shared chat only when both are enabled members and one of them owns it",
    () =>
      Effect.gen(function* () {
        yield* withoutSeededShares;

        const toAllHands = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: new Date(AT),
        });
        const toFrens = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: new Date(AT + MINUTE),
        });
        const austins = yield* seedConversation({
          memberId: AUSTIN_MEMBER_ID,
          lastMessageAt: new Date(AT + 2 * MINUTE),
        });

        yield* grantCircleShare({ conversationId: toAllHands, teamId: ALL_HANDS_TEAM_ID });
        yield* grantCircleShare({ conversationId: toFrens, teamId: FRENS_TEAM_ID });
        yield* grantCircleShare({ conversationId: austins, teamId: ALL_HANDS_TEAM_ID });

        expect(yield* sharedAgentChatIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual([toAllHands]);
        expect(yield* sharedAgentChatIds(FABIA_CTX, BRUNO_MEMBER_ID)).toEqual([toAllHands]);
        expect(yield* sharedAgentChatIds(FABIA_CTX, AUSTIN_MEMBER_ID)).toEqual([austins]);
        expect(yield* sharedAgentChatIds(BRUNO_CTX, AUSTIN_MEMBER_ID)).toEqual([
          austins,
          toFrens,
          toAllHands,
        ]);
        expect(yield* sharedAgentChatIds(AUSTIN_CTX, BRUNO_MEMBER_ID)).toEqual([
          austins,
          toFrens,
          toAllHands,
        ]);

        yield* disableMembership({ teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID });

        expect(yield* sharedAgentChatIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves out archived, deleted and subagent chats",
    () =>
      Effect.gen(function* () {
        yield* withoutSeededShares;

        const root = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: new Date(AT),
        });
        const archived = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: new Date(AT + MINUTE),
          archivedAt: new Date(AT + HOUR),
        });
        const deleted = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: new Date(AT + 2 * MINUTE),
          deletedAt: new Date(AT + HOUR),
        });
        const subagent = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: new Date(AT + 3 * MINUTE),
          parentId: root,
        });

        yield* Effect.forEach([root, archived, deleted, subagent], (conversationId) =>
          grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID }),
        );

        expect(yield* sharedAgentChatIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual([root]);
        expect(yield* sharedAgentChatIds(FABIA_CTX, BRUNO_MEMBER_ID)).toEqual([root]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "orders by newest message first and stops at the limit",
    () =>
      Effect.gen(function* () {
        yield* withoutSeededShares;

        const chats = yield* Effect.forEach(
          Array.makeBy(DM_SHARED_AGENT_CHATS_LIMIT + 1, (index) => AT + index * MINUTE),
          (lastMessageAt) =>
            seedConversation({
              memberId: BRUNO_MEMBER_ID,
              lastMessageAt: new Date(lastMessageAt),
            }).pipe(
              Effect.tap((conversationId) =>
                grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID }),
              ),
            ),
        );

        expect(yield* sharedAgentChatIds(BRUNO_CTX, FABIA_MEMBER_ID)).toEqual(
          Array.take(Array.reverse(chats), DM_SHARED_AGENT_CHATS_LIMIT),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("[zero.queries] dmContext next call", () => {
  it.effect(
    "returns the pair's unscheduled DM call to both people and to no other pair",
    () =>
      Effect.gen(function* () {
        const callId = yield* seedCall({
          scope: PAIR_DM_CALL,
          createdById: BRUNO_MEMBER_ID,
          participantIds: PAIR,
        });

        const call = yield* nextCall(BRUNO_CTX, FABIA_MEMBER_ID);

        expect(call).toMatchObject({ id: callId, status: "scheduled", scheduledFor: null });
        expect(
          new Set(Array.map(call?.participants ?? [], ({ member }) => member?.user?.id)),
        ).toEqual(new Set([BRUNO_USER_ID, FABIA_USER_ID]));
        expect(yield* nextCallId(FABIA_CTX, BRUNO_MEMBER_ID)).toBe(callId);
        expect(yield* nextCallId(BRUNO_CTX, AUSTIN_MEMBER_ID)).toBeUndefined();
        expect(yield* nextCallId(AUSTIN_CTX, BRUNO_MEMBER_ID)).toBeUndefined();
        expect(yield* nextCallId(AUSTIN_CTX, FABIA_MEMBER_ID)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "returns a future circle call both are invited to and skips one the partner is not on",
    () =>
      Effect.gen(function* () {
        const withoutFabia = yield* seedCall({
          scope: ALL_HANDS_CALL,
          createdById: AUSTIN_MEMBER_ID,
          participantIds: [BRUNO_MEMBER_ID],
          scheduledFor: AT + HOUR,
        });

        expect(yield* nextCallId(BRUNO_CTX, FABIA_MEMBER_ID)).toBeUndefined();
        expect(yield* nextCallId(FABIA_CTX, BRUNO_MEMBER_ID)).toBeUndefined();
        expect(yield* nextCallId(BRUNO_CTX, AUSTIN_MEMBER_ID)).toBe(withoutFabia);

        const withBoth = yield* seedCall({ ...ALL_HANDS_PAIR_CALL, scheduledFor: AT + 2 * HOUR });

        const call = yield* nextCall(BRUNO_CTX, FABIA_MEMBER_ID);

        expect(call).toMatchObject({
          id: withBoth,
          team: { id: ALL_HANDS_TEAM_ID },
          post: { id: ALL_HANDS_DISCUSSION_POST_ID },
        });
        expect(yield* nextCallId(FABIA_CTX, BRUNO_MEMBER_ID)).toBe(withBoth);

        yield* disableMembership({ teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID });

        expect(yield* nextCallId(BRUNO_CTX, FABIA_MEMBER_ID)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "counts the person who created the call as being on it",
    () =>
      Effect.gen(function* () {
        const callId = yield* seedCall({
          scope: ALL_HANDS_CALL,
          createdById: FABIA_MEMBER_ID,
          participantIds: [BRUNO_MEMBER_ID],
          scheduledFor: AT + HOUR,
        });

        expect(yield* nextCallId(BRUNO_CTX, FABIA_MEMBER_ID)).toBe(callId);
        expect(yield* nextCallId(FABIA_CTX, BRUNO_MEMBER_ID)).toBe(callId);
        expect(yield* nextCallId(BRUNO_CTX, AUSTIN_MEMBER_ID)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "skips past, ended and cancelled calls and returns one starting now or already live",
    () =>
      Effect.gen(function* () {
        const dmCall = { scope: PAIR_DM_CALL, createdById: BRUNO_MEMBER_ID, participantIds: PAIR };

        yield* seedCall({ ...ALL_HANDS_PAIR_CALL, scheduledFor: AT - HOUR });
        yield* seedCall({ ...ALL_HANDS_PAIR_CALL, status: "ended", scheduledFor: AT + HOUR });
        yield* seedCall({ ...ALL_HANDS_PAIR_CALL, status: "cancelled", scheduledFor: AT + HOUR });
        yield* seedCall({ ...dmCall, status: "ended" });
        yield* seedCall({ ...dmCall, status: "cancelled" });

        expect(yield* nextCallId(BRUNO_CTX, FABIA_MEMBER_ID)).toBeUndefined();
        expect(yield* nextCallId(FABIA_CTX, BRUNO_MEMBER_ID)).toBeUndefined();

        const startingNow = yield* seedCall({ ...ALL_HANDS_PAIR_CALL, scheduledFor: AT });

        expect(yield* nextCallId(BRUNO_CTX, FABIA_MEMBER_ID)).toBe(startingNow);

        const live = yield* seedCall({
          ...ALL_HANDS_PAIR_CALL,
          status: "live",
          scheduledFor: AT - HOUR,
        });

        expect(yield* nextCallId(BRUNO_CTX, FABIA_MEMBER_ID)).toBe(live);
        expect(yield* nextCallId(FABIA_CTX, BRUNO_MEMBER_ID)).toBe(live);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "prefers the earliest future call, then a live one, then an unscheduled one by age",
    () =>
      Effect.gen(function* () {
        yield* seedCall({ ...ALL_HANDS_PAIR_CALL, scheduledFor: AT + 2 * HOUR });
        const sooner = yield* seedCall({ ...ALL_HANDS_PAIR_CALL, scheduledFor: AT + HOUR });

        expect(yield* nextCallId(BRUNO_CTX, FABIA_MEMBER_ID)).toBe(sooner);

        const live = yield* seedCall({
          ...ALL_HANDS_PAIR_CALL,
          status: "live",
          scheduledFor: AT - HOUR,
        });

        expect(yield* nextCallId(BRUNO_CTX, FABIA_MEMBER_ID)).toBe(live);

        const ringing = yield* seedCall({
          scope: PAIR_DM_CALL,
          createdById: FABIA_MEMBER_ID,
          participantIds: PAIR,
        });

        expect(yield* nextCallId(BRUNO_CTX, FABIA_MEMBER_ID)).toBe(ringing);
        expect(yield* nextCallId(FABIA_CTX, BRUNO_MEMBER_ID)).toBe(ringing);

        const instant = yield* seedCall({
          ...ALL_HANDS_PAIR_CALL,
          status: "live",
          createdAt: AT - HOUR,
        });

        expect(yield* nextCallId(BRUNO_CTX, FABIA_MEMBER_ID)).toBe(instant);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "never shows the caller a call in a circle they are not in",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const callId = yield* seedCall({
          scope: FRENS_CALL,
          createdById: BRUNO_MEMBER_ID,
          participantIds: [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID],
          scheduledFor: AT + HOUR,
        });

        expect(yield* nextCallId(BRUNO_CTX, AUSTIN_MEMBER_ID)).toBe(callId);
        expect(yield* nextCallId(AUSTIN_CTX, BRUNO_MEMBER_ID)).toBe(callId);
        expect(yield* nextCallId(FABIA_CTX, BRUNO_MEMBER_ID)).toBeUndefined();
        expect(yield* nextCallId(FABIA_CTX, AUSTIN_MEMBER_ID)).toBeUndefined();

        yield* db.callParticipant.create({
          data: {
            callId,
            kind: "member",
            identity: `member:${FABIA_MEMBER_ID}`,
            memberId: FABIA_MEMBER_ID,
          },
        });

        expect(yield* nextCallId(FABIA_CTX, BRUNO_MEMBER_ID)).toBeUndefined();
        expect(yield* nextCallId(FABIA_CTX, AUSTIN_MEMBER_ID)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
