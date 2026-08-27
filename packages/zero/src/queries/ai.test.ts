import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { aiQueries } from "#queries/ai";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const fabiaContext = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

interface SeedConversationOptions {
  memberId: string;
  lastMessageAt: Date;
  parentId?: string;
  deletedAt?: Date;
  ongoingStreamId?: string;
  hasError?: boolean;
}

const seedConversation = Effect.fn("test.seedConversation")(function* ({
  memberId,
  lastMessageAt,
  parentId,
  deletedAt,
  ongoingStreamId,
  hasError,
}: SeedConversationOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId,
      organizationId: REINTERSECT_ORG_ID,
      parentId,
      deletedAt,
      ongoingStreamId,
      hasError,
      title: `Conversation ${id}`,
      lastMessageAt,
    },
  });

  return id;
});

interface SeedAssistantEventOptions {
  conversationId: string;
  sortPath: string;
}

const seedAssistantEvent = Effect.fn("test.seedAssistantEvent")(function* ({
  conversationId,
  sortPath,
}: SeedAssistantEventOptions) {
  const db = yield* PrismaService;
  const messageId = createId();

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: messageId,
      conversationId,
      message: { id: messageId, role: "assistant", parts: [] },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: createId(), conversationId, sortPath, assistantMessageId: messageId },
  });

  return messageId;
});

const at = (minutes: number) => new Date(Date.UTC(2027, 0, 1, 0, minutes));

describe("ai.conversations", () => {
  it.effect(
    "returns only the injected member's root conversations, newest activity first",
    () =>
      Effect.gen(function* () {
        const oldest = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const newest = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(20),
        });
        const middle = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(10),
        });
        const fabias = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(30),
        });
        yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(40),
          parentId: oldest,
        });

        const rows = yield* runZQL(
          aiQueries.conversations.fn({
            args: { dir: "backward", limit: 10, start: null },
            ctx: brunoContext,
          }),
        );

        expect(rows.slice(0, 3).map(({ id }) => id)).toStrictEqual([newest, middle, oldest]);
        expect(rows.map(({ id }) => id)).not.toContain(fabias);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "pages backward from a cursor without repeating the cursor row",
    () =>
      Effect.gen(function* () {
        const first = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(30) });
        const second = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(20),
        });
        const third = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(10) });

        const page = yield* runZQL(
          aiQueries.conversations.fn({
            args: { dir: "backward", limit: 1, start: null },
            ctx: brunoContext,
          }),
        );
        const nextPage = yield* runZQL(
          aiQueries.conversations.fn({
            args: {
              dir: "backward",
              limit: 2,
              start: { id: first, lastMessageAt: at(30).getTime() },
            },
            ctx: brunoContext,
          }),
        );

        expect(page.map(({ id }) => id)).toStrictEqual([first]);
        expect(nextPage.map(({ id }) => id)).toStrictEqual([second, third]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "exposes the injected member's read state on each row",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });

        yield* db.memberAgentConversationRead.create({
          data: { conversationId, memberId: BRUNO_MEMBER_ID, lastReadAt: at(5) },
        });

        const rows = yield* runZQL(
          aiQueries.conversations.fn({
            args: { dir: "backward", limit: 10, start: null },
            ctx: brunoContext,
          }),
        );

        expect(rows[0]?.readStates?.lastReadAt).toBe(at(5).getTime());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "exposes only the injected member's mute on each row",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });

        yield* db.memberAgentConversationMute.create({
          data: { conversationId, memberId: FABIA_MEMBER_ID },
        });

        const rows = yield* runZQL(
          aiQueries.conversations.fn({
            args: { dir: "backward", limit: 10, start: null },
            ctx: brunoContext,
          }),
        );

        expect(rows[0]?.mutes ?? null).toBeNull();

        yield* db.memberAgentConversationMute.create({
          data: { conversationId, memberId: BRUNO_MEMBER_ID },
        });

        const muted = yield* runZQL(
          aiQueries.conversations.fn({
            args: { dir: "backward", limit: 10, start: null },
            ctx: brunoContext,
          }),
        );

        expect(muted[0]?.mutes?.memberId).toBe(BRUNO_MEMBER_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai.conversations filters", () => {
  it.effect(
    "returns only the member's running conversations for the running filter",
    () =>
      Effect.gen(function* () {
        const running = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(10),
          ongoingStreamId: "stream-1",
        });
        const failed = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(20),
          hasError: true,
        });
        const idle = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(30) });
        const foreignRunning = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(40),
          ongoingStreamId: "stream-2",
        });

        const rows = yield* runZQL(
          aiQueries.conversations.fn({
            args: { filter: "running", dir: "backward", limit: 100, start: null },
            ctx: brunoContext,
          }),
        );

        const ids = rows.map(({ id }) => id);
        expect(ids).toContain(running);
        expect(ids).not.toContain(failed);
        expect(ids).not.toContain(idle);
        expect(ids).not.toContain(foreignRunning);
        expect(rows.every((row) => row.ongoingStreamId !== null)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns only the member's failed conversations for the failed filter",
    () =>
      Effect.gen(function* () {
        const failed = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(10),
          hasError: true,
        });
        const running = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(20),
          ongoingStreamId: "stream-1",
        });
        const idle = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(30) });

        const rows = yield* runZQL(
          aiQueries.conversations.fn({
            args: { filter: "failed", dir: "backward", limit: 100, start: null },
            ctx: brunoContext,
          }),
        );

        const ids = rows.map(({ id }) => id);
        expect(ids).toContain(failed);
        expect(ids).not.toContain(running);
        expect(ids).not.toContain(idle);
        expect(rows.every((row) => row.hasError)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai.conversation", () => {
  it.effect(
    "resolves a root conversation for its owner and hides it from other members",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });

        const owned = yield* runZQL(
          aiQueries.conversation.fn({ args: { id: conversationId }, ctx: brunoContext }),
        );
        const foreign = yield* runZQL(
          aiQueries.conversation.fn({ args: { id: conversationId }, ctx: fabiaContext }),
        );

        expect(owned?.id).toBe(conversationId);
        expect(owned).toHaveProperty("readStates");
        expect(foreign).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "does not resolve a sub-conversation",
    () =>
      Effect.gen(function* () {
        const parentId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const childId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(10),
          parentId,
        });

        const child = yield* runZQL(
          aiQueries.conversation.fn({ args: { id: childId }, ctx: brunoContext }),
        );

        expect(child).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "does not resolve a soft-deleted conversation",
    () =>
      Effect.gen(function* () {
        const deletedId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
          deletedAt: at(5),
        });

        const deleted = yield* runZQL(
          aiQueries.conversation.fn({ args: { id: deletedId }, ctx: brunoContext }),
        );

        expect(deleted).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai soft deletion", () => {
  it.effect(
    "keeps soft-deleted conversations out of the list",
    () =>
      Effect.gen(function* () {
        const live = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(10) });
        const deleted = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(20),
          deletedAt: at(25),
        });

        const rows = yield* runZQL(
          aiQueries.conversations.fn({
            args: { dir: "backward", limit: 10, start: null },
            ctx: brunoContext,
          }),
        );

        expect(rows[0]?.id).toBe(live);
        expect(rows.map(({ id }) => id)).not.toContain(deleted);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides the events of a soft-deleted conversation from both event queries",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
          deletedAt: at(5),
        });
        const messageId = yield* seedAssistantEvent({ conversationId, sortPath: "00000000000001" });

        const page = yield* runZQL(
          aiQueries.conversationEvents.fn({
            args: { conversationId, dir: "forward", limit: 10, start: null },
            ctx: brunoContext,
          }),
        );
        const single = yield* runZQL(
          aiQueries.conversationEventByMessageId.fn({
            args: { conversationId, messageId },
            ctx: brunoContext,
          }),
        );

        expect(page).toStrictEqual([]);
        expect(single).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "still serves the events of a live conversation",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const messageId = yield* seedAssistantEvent({ conversationId, sortPath: "00000000000001" });

        const page = yield* runZQL(
          aiQueries.conversationEvents.fn({
            args: { conversationId, dir: "forward", limit: 10, start: null },
            ctx: brunoContext,
          }),
        );
        const single = yield* runZQL(
          aiQueries.conversationEventByMessageId.fn({
            args: { conversationId, messageId },
            ctx: brunoContext,
          }),
        );

        expect(page).toHaveLength(1);
        expect(single?.assistantMessageId).toBe(messageId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const austinContext = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const grantMemberShare = Effect.fn("test.grantMemberShare")(function* (options: {
  conversationId: string;
  memberId: string;
}) {
  const db = yield* PrismaService;

  yield* db.sharedMemberToMemberAgentConversation.create({
    data: {
      id: createId(),
      conversationId: options.conversationId,
      memberId: options.memberId,
      permission: "readWrite",
      grantedById: BRUNO_MEMBER_ID,
    },
  });
});

const grantCircleShare = Effect.fn("test.grantCircleShare")(function* (options: {
  conversationId: string;
  teamId: string;
}) {
  const db = yield* PrismaService;

  yield* db.sharedCircleToMemberAgentConversation.create({
    data: {
      id: createId(),
      conversationId: options.conversationId,
      teamId: options.teamId,
      permission: "readWrite",
      grantedById: BRUNO_MEMBER_ID,
    },
  });
});

const seedParticipant = Effect.fn("test.seedParticipant")(function* (options: {
  conversationId: string;
  memberId: string;
  lastParticipatedAt: Date;
}) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationParticipant.create({
    data: {
      id: createId(),
      conversationId: options.conversationId,
      memberId: options.memberId,
      lastParticipatedAt: options.lastParticipatedAt,
    },
  });
});

describe("ai sharing access", () => {
  it.effect(
    "lists conversations shared with the caller and hides them from bystanders",
    () =>
      Effect.gen(function* () {
        const shared = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const unshared = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(10),
        });

        yield* grantMemberShare({ conversationId: shared, memberId: FABIA_MEMBER_ID });

        const fabiaRows = yield* runZQL(
          aiQueries.conversations.fn({
            args: { dir: "backward", limit: 10, start: null },
            ctx: fabiaContext,
          }),
        );
        const austinRows = yield* runZQL(
          aiQueries.conversations.fn({
            args: { dir: "backward", limit: 10, start: null },
            ctx: austinContext,
          }),
        );

        expect(fabiaRows.map(({ id }) => id)).toContain(shared);
        expect(fabiaRows.map(({ id }) => id)).not.toContain(unshared);
        expect(austinRows.map(({ id }) => id)).not.toContain(shared);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "splits sharedWithMe and sharedByMe by ownership over the accessible base",
    () =>
      Effect.gen(function* () {
        const memberShared = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const circleShared = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(10),
        });
        const unshared = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(20),
        });

        yield* grantMemberShare({ conversationId: memberShared, memberId: FABIA_MEMBER_ID });
        yield* grantCircleShare({ conversationId: circleShared, teamId: FRENS_TEAM_ID });

        const fabiaSharedWithMe = yield* runZQL(
          aiQueries.conversations.fn({
            args: { filter: "sharedWithMe", dir: "backward", limit: 10, start: null },
            ctx: fabiaContext,
          }),
        );
        const brunoSharedByMe = yield* runZQL(
          aiQueries.conversations.fn({
            args: { filter: "sharedByMe", dir: "backward", limit: 10, start: null },
            ctx: brunoContext,
          }),
        );
        const fabiaSharedByMe = yield* runZQL(
          aiQueries.conversations.fn({
            args: { filter: "sharedByMe", dir: "backward", limit: 10, start: null },
            ctx: fabiaContext,
          }),
        );

        expect(fabiaSharedWithMe.map(({ id }) => id)).toContain(memberShared);
        expect(fabiaSharedWithMe.map(({ id }) => id)).not.toContain(circleShared);
        expect(fabiaSharedWithMe.map(({ id }) => id)).not.toContain(unshared);
        expect(brunoSharedByMe.map(({ id }) => id)).toContain(memberShared);
        expect(brunoSharedByMe.map(({ id }) => id)).toContain(circleShared);
        expect(brunoSharedByMe.map(({ id }) => id)).not.toContain(unshared);
        expect(fabiaSharedByMe.map(({ id }) => id)).not.toContain(memberShared);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves event pages to member and circle grantees but zero rows to non-grantees",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const decoy = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(5),
        });
        const messageId = yield* seedAssistantEvent({ conversationId, sortPath: "00000000000001" });
        yield* seedAssistantEvent({ conversationId: decoy, sortPath: "00000000000002" });

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID });
        yield* grantCircleShare({ conversationId, teamId: FRENS_TEAM_ID });

        const eventPage = (ctx: typeof brunoContext) =>
          runZQL(
            aiQueries.conversationEvents.fn({
              args: { conversationId, dir: "forward", limit: 10, start: null },
              ctx,
            }),
          );

        const owner = yield* eventPage(brunoContext);
        const memberGrantee = yield* eventPage(fabiaContext);
        const circleGrantee = yield* eventPage(austinContext);

        expect(owner.map(({ assistantMessageId }) => assistantMessageId)).toStrictEqual([
          messageId,
        ]);
        expect(memberGrantee).toHaveLength(1);
        expect(circleGrantee).toHaveLength(1);

        const db = yield* PrismaService;
        yield* db.sharedMemberToMemberAgentConversation.deleteMany({ where: { conversationId } });
        yield* db.sharedCircleToMemberAgentConversation.deleteMany({ where: { conversationId } });

        const revoked = yield* eventPage(fabiaContext);
        const revokedSingle = yield* runZQL(
          aiQueries.conversationEventByMessageId.fn({
            args: { conversationId, messageId },
            ctx: fabiaContext,
          }),
        );

        expect(revoked).toStrictEqual([]);
        expect(revokedSingle).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai seeded shared conversations", () => {
  it.effect(
    "wires the seeded share fixtures into filters, sidebars, and grants",
    () =>
      Effect.gen(function* () {
        const sharedWithMe = (ctx: typeof brunoContext) =>
          runZQL(
            aiQueries.conversations.fn({
              args: { filter: "sharedWithMe", dir: "backward", limit: 50, start: null },
              ctx,
            }),
          ).pipe(Effect.map((rows) => rows.map(({ id }) => id)));
        const sidebar = (ctx: typeof brunoContext) =>
          runZQL(
            aiQueries.sidebarConversations.fn({
              args: { dir: "backward", limit: 50, start: null },
              ctx,
            }),
          ).pipe(Effect.map((rows) => rows.map(({ conversationId }) => conversationId)));

        const brunoSharedWithMe = yield* sharedWithMe(brunoContext);
        const austinSharedWithMe = yield* sharedWithMe(austinContext);
        const fabiaSharedWithMe = yield* sharedWithMe(fabiaContext);
        const brunoSidebar = yield* sidebar(brunoContext);
        const fabiaSidebar = yield* sidebar(fabiaContext);

        expect(brunoSharedWithMe).toContain("ltcvsharedinvite");
        expect(austinSharedWithMe).toContain("ltcvsharedcircle");
        expect(fabiaSharedWithMe).toContain("ltcvsharedactive");
        expect(fabiaSharedWithMe).not.toContain("ltcvsharedcircle");

        expect(brunoSidebar).toContain("ltcvsharedactive");
        expect(brunoSidebar).toContain("ltcvsharedcircle");
        expect(brunoSidebar).toContain("ltcvunread");
        expect(brunoSidebar).not.toContain("ltcvsharedinvite");
        expect(fabiaSidebar).toContain("ltcvsharedactive");
        expect(fabiaSidebar).toContain("ltcvsharedinvite");

        const active = yield* runZQL(
          aiQueries.conversation.fn({ args: { id: "ltcvsharedactive" }, ctx: brunoContext }),
        );

        expect(active?.hasMultipleParticipants).toBe(true);
        expect(active?.lastRespondedById).toBe(FABIA_MEMBER_ID);
        expect(active?.sharedWithMembers?.map(({ memberId }) => memberId)).toStrictEqual([
          FABIA_MEMBER_ID,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai.sidebarConversations", () => {
  it.effect(
    "orders by the caller's participation, not conversation activity",
    () =>
      Effect.gen(function* () {
        const activeButStale = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(60),
        });
        const quietButRecent = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });

        yield* seedParticipant({
          conversationId: activeButStale,
          memberId: BRUNO_MEMBER_ID,
          lastParticipatedAt: at(1),
        });
        yield* seedParticipant({
          conversationId: quietButRecent,
          memberId: BRUNO_MEMBER_ID,
          lastParticipatedAt: at(50),
        });

        const rows = yield* runZQL(
          aiQueries.sidebarConversations.fn({
            args: { dir: "backward", limit: 50, start: null },
            ctx: brunoContext,
          }),
        );

        const ids = rows.map(({ conversationId }) => conversationId);

        expect(ids.indexOf(quietButRecent)).toBeGreaterThanOrEqual(0);
        expect(ids.indexOf(activeButStale)).toBeGreaterThan(ids.indexOf(quietButRecent));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "shows a shared conversation only once the caller has a participant row",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID });

        const before = yield* runZQL(
          aiQueries.sidebarConversations.fn({
            args: { dir: "backward", limit: 10, start: null },
            ctx: fabiaContext,
          }),
        );

        yield* seedParticipant({
          conversationId,
          memberId: FABIA_MEMBER_ID,
          lastParticipatedAt: at(5),
        });

        const after = yield* runZQL(
          aiQueries.sidebarConversations.fn({
            args: { dir: "backward", limit: 10, start: null },
            ctx: fabiaContext,
          }),
        );

        expect(before.map(({ conversationId: id }) => id)).not.toContain(conversationId);
        expect(after.map(({ conversationId: id }) => id)).toContain(conversationId);
        expect(
          after.find(({ conversationId: id }) => id === conversationId)?.conversation?.id,
        ).toBe(conversationId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps the participant row but hides revoked and deleted conversations",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const revokedConversation = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const deletedConversation = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(10),
        });

        yield* grantMemberShare({
          conversationId: revokedConversation,
          memberId: FABIA_MEMBER_ID,
        });
        yield* seedParticipant({
          conversationId: revokedConversation,
          memberId: FABIA_MEMBER_ID,
          lastParticipatedAt: at(5),
        });
        yield* seedParticipant({
          conversationId: deletedConversation,
          memberId: FABIA_MEMBER_ID,
          lastParticipatedAt: at(15),
        });

        yield* db.sharedMemberToMemberAgentConversation.deleteMany({
          where: { conversationId: revokedConversation },
        });
        yield* db.memberAgentConversation.update({
          where: { id: deletedConversation },
          data: { deletedAt: new Date() },
        });

        const rows = yield* runZQL(
          aiQueries.sidebarConversations.fn({
            args: { dir: "backward", limit: 10, start: null },
            ctx: fabiaContext,
          }),
        );

        expect(rows.map(({ conversationId }) => conversationId)).not.toContain(revokedConversation);
        expect(rows.map(({ conversationId }) => conversationId)).not.toContain(deletedConversation);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai event reactions", () => {
  it.effect(
    "relates ordered reactions with member profiles on both message kinds",
    () =>
      Effect.gen(function* () {
        const page = yield* runZQL(
          aiQueries.conversationEvents.fn({
            args: { conversationId: "ltcvsharedactive", dir: "forward", limit: 10, start: null },
            ctx: fabiaContext,
          }),
        );

        const userEvent = page.find((event) => event.userMessage?.id === "ltshactiveu1");
        const assistantEvent = page.find(
          (event) => event.assistantMessage?.id === "ltshactiveassista0000002",
        );

        expect(userEvent?.userMessage?.reactions).toHaveLength(1);
        expect(userEvent?.userMessage?.reactions?.[0]?.emoji).toBe("👍");
        expect(userEvent?.userMessage?.reactions?.[0]?.member?.user?.firstName).toBeTruthy();

        const reactions = assistantEvent?.assistantMessage?.reactions ?? [];

        expect(reactions.map(({ id }) => id)).toStrictEqual([
          "ltshreactactive2",
          "ltshreactactive3",
          "ltshreactactive4",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves reactions through the single-event query",
    () =>
      Effect.gen(function* () {
        const single = yield* runZQL(
          aiQueries.conversationEventByMessageId.fn({
            args: { conversationId: "ltcvsharedactive", messageId: "ltshactiveassista0000002" },
            ctx: brunoContext,
          }),
        );

        expect(single?.assistantMessage?.reactions).toHaveLength(3);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
