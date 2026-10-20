import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  runZQL,
  seedConversation,
} from "#__test__/index";
import { conversationTurnState } from "#helpers/turnState";
import { aiQueries } from "#queries/ai";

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

interface SeedSystemEventOptions {
  conversationId: string;
  sortPath: string;
  kind: string;
  data: Record<string, unknown>;
}

const seedSystemEvent = Effect.fn("test.seedSystemEvent")(function* ({
  conversationId,
  sortPath,
  kind,
  data,
}: SeedSystemEventOptions) {
  const db = yield* PrismaService;
  const systemEventId = createId();

  yield* db.memberAgentConversationSystemEvent.create({
    data: { id: systemEventId, conversationId, kind, data: data as never },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: createId(), conversationId, sortPath, systemEventId },
  });

  return systemEventId;
});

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

interface SeedLegacyTurnStateOptions {
  readonly lastMessageAt: Date;
  readonly legacyOngoingStreamId?: string;
  readonly legacyHasError?: boolean;
}

const seedLegacyTurnState = Effect.fn("test.seedLegacyTurnState")(function* ({
  lastMessageAt,
  ...legacy
}: SeedLegacyTurnStateOptions) {
  const db = yield* PrismaService;
  const id = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt });

  yield* db.memberAgentConversationState.deleteMany({ where: { id } });
  yield* db.memberAgentConversation.update({ where: { id }, data: legacy });

  return id;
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
        const legacyRunning = yield* seedLegacyTurnState({
          lastMessageAt: at(50),
          legacyOngoingStreamId: "stream-legacy",
        });

        const rows = yield* runZQL(
          aiQueries.conversations.fn({
            args: { filter: "running", dir: "backward", limit: 100, start: null },
            ctx: brunoContext,
          }),
        );

        const ids = rows.map(({ id }) => id);
        expect(ids).toContain(running);
        expect(ids).toContain(legacyRunning);
        expect(ids).not.toContain(failed);
        expect(ids).not.toContain(idle);
        expect(ids).not.toContain(foreignRunning);
        expect(rows.every((row) => conversationTurnState(row).ongoingStreamId !== null)).toBe(true);
        expect(rows.find(({ id }) => id === running)?.state?.ongoingStreamId).toBe("stream-1");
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
        const legacyFailed = yield* seedLegacyTurnState({
          lastMessageAt: at(40),
          legacyHasError: true,
        });

        const rows = yield* runZQL(
          aiQueries.conversations.fn({
            args: { filter: "failed", dir: "backward", limit: 100, start: null },
            ctx: brunoContext,
          }),
        );

        const ids = rows.map(({ id }) => id);
        expect(ids).toContain(failed);
        expect(ids).toContain(legacyFailed);
        expect(ids).not.toContain(running);
        expect(ids).not.toContain(idle);
        expect(rows.every((row) => conversationTurnState(row).hasError)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "lists archived conversations only under the archived filter",
    () =>
      Effect.gen(function* () {
        const active = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(10),
        });
        const archived = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(20),
          archivedAt: at(25),
        });
        const archivedRunning = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(30),
          archivedAt: at(35),
          ongoingStreamId: "stream-1",
        });
        const foreignArchived = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(40),
          archivedAt: at(45),
        });

        const list = (filter?: "archived" | "running") =>
          runZQL(
            aiQueries.conversations.fn({
              args: { filter, dir: "backward", limit: 100, start: null },
              ctx: brunoContext,
            }),
          ).pipe(Effect.map((rows) => rows.map(({ id }) => id)));

        const all = yield* list();
        const archivedIds = yield* list("archived");
        const runningIds = yield* list("running");

        expect(all).toContain(active);
        expect(all).not.toContain(archived);
        expect(all).not.toContain(archivedRunning);
        expect(archivedIds).toEqual(expect.arrayContaining([archived, archivedRunning]));
        expect(archivedIds).not.toContain(active);
        expect(archivedIds).not.toContain(foreignArchived);
        expect(runningIds).not.toContain(archivedRunning);

        const listed = (id: string, filter?: "archived") =>
          runZQL(aiQueries.listedConversation.fn({ args: { id, filter }, ctx: brunoContext }));

        expect((yield* listed(archived, "archived"))?.id).toBe(archived);
        expect(yield* listed(archived)).toBeUndefined();
        expect((yield* listed(active))?.id).toBe(active);
        expect(yield* listed(active, "archived")).toBeUndefined();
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

  it.effect(
    "serves compaction and execute system events but keeps other system events out of the page",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });

        yield* seedAssistantEvent({ conversationId, sortPath: "00000000000001" });
        const compactionId = yield* seedSystemEvent({
          conversationId,
          sortPath: "00000000000002",
          kind: "compaction",
          data: { status: "done", summary: "Earlier context.", durationMs: 1200 },
        });
        yield* seedSystemEvent({
          conversationId,
          sortPath: "00000000000003",
          kind: "coding-command-completed",
          data: { summary: "command finished" },
        });
        const executeId = yield* seedSystemEvent({
          conversationId,
          sortPath: "00000000000000",
          kind: "execute",
          data: { kind: "execute", postId: "post-1" },
        });

        const page = yield* runZQL(
          aiQueries.conversationEvents.fn({
            args: { conversationId, dir: "forward", limit: 10, start: null },
            ctx: brunoContext,
          }),
        );

        expect(page).toHaveLength(3);
        expect(page[0]?.systemEventId).toBe(executeId);
        expect(page[0]?.systemEvent?.kind).toBe("execute");
        expect(page[2]?.systemEventId).toBe(compactionId);
        expect(page[2]?.systemEvent?.kind).toBe("compaction");
        expect(page[2]?.systemEvent?.data).toMatchObject({ status: "done" });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const austinContext = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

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
    "finds overflow after excluding multiple already-visible conversations",
    () =>
      Effect.gen(function* () {
        const ids = yield* Effect.forEach([1, 2, 3], (minute) =>
          Effect.gen(function* () {
            const conversationId = yield* seedConversation({
              memberId: BRUNO_MEMBER_ID,
              lastMessageAt: at(minute),
            });

            yield* seedParticipant({
              conversationId,
              memberId: BRUNO_MEMBER_ID,
              lastParticipatedAt: at(minute),
            });

            return conversationId;
          }),
        );
        const result = yield* runZQL(
          aiQueries.sidebarConversations.fn({
            args: { dir: "backward", limit: 1, excludedConversationIds: ids.slice(1) },
            ctx: brunoContext,
          }),
        );

        expect(result.map(({ conversationId }) => conversationId)).toEqual([ids[0]]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "drops archived conversations from the sidebar and suggestions but keeps them findable",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
          archivedAt: at(5),
        });

        yield* seedParticipant({
          conversationId,
          memberId: BRUNO_MEMBER_ID,
          lastParticipatedAt: at(10),
        });

        const sidebar = yield* runZQL(
          aiQueries.sidebarConversations.fn({
            args: { dir: "backward", limit: 50, start: null },
            ctx: brunoContext,
          }),
        );
        const unfinished = yield* unfinishedConversations(brunoContext, at(0));
        const byId = yield* runZQL(
          aiQueries.conversation.fn({ args: { id: conversationId }, ctx: brunoContext }),
        );
        const byIds = yield* runZQL(
          aiQueries.conversationsByIds.fn({ args: { ids: [conversationId] }, ctx: brunoContext }),
        );
        const byTitle = yield* runZQL(
          aiQueries.searchConversations.fn({
            args: { search: conversationId },
            ctx: brunoContext,
          }),
        );

        expect(sidebar.map((row) => row.conversationId)).not.toContain(conversationId);
        expect(unfinished.map((row) => row.conversationId)).not.toContain(conversationId);
        expect(byId?.id).toBe(conversationId);
        expect(byIds.map(({ id }) => id)).toEqual([conversationId]);
        expect(byTitle.map(({ id }) => id)).toEqual([conversationId]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps sidebar status and bounded share presence without profiles",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });

        yield* seedParticipant({
          conversationId,
          memberId: BRUNO_MEMBER_ID,
          lastParticipatedAt: at(10),
        });
        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID });
        yield* grantMemberShare({ conversationId, memberId: AUSTIN_MEMBER_ID });
        yield* grantCircleShare({ conversationId, teamId: FRENS_TEAM_ID });
        yield* db.memberAgentConversationRead.create({
          data: { conversationId, memberId: BRUNO_MEMBER_ID, lastReadAt: at(5) },
        });
        yield* db.memberAgentConversationMute.create({
          data: { conversationId, memberId: BRUNO_MEMBER_ID },
        });
        yield* seedSystemEvent({
          conversationId,
          sortPath: "a0",
          kind: "agent_initiation",
          data: {},
        });

        const rows = yield* runZQL(
          aiQueries.sidebarConversations.fn({
            args: { limit: 11, dir: "backward" },
            ctx: brunoContext,
          }),
        );
        const conversation = rows.find(
          (row) => row.conversationId === conversationId,
        )?.conversation;

        expect(conversation?.readStates?.lastReadAt).toBe(at(5).getTime());
        expect(conversation?.mutes?.memberId).toBe(BRUNO_MEMBER_ID);
        expect(conversation?.systemEvents?.kind).toBe("agent_initiation");
        expect(conversation?.sharedWithMembers).toHaveLength(1);
        expect(conversation?.sharedWithCircles).toHaveLength(1);
        expect(conversation?.sharedWithMembers[0]).not.toHaveProperty("member");
        expect(conversation?.sharedWithCircles[0]).not.toHaveProperty("team");
        expect(conversation).not.toHaveProperty("member");

        const unfinished = yield* unfinishedConversations(brunoContext, at(0));
        const suggestion = unfinished.find(
          (row) => row.conversationId === conversationId,
        )?.conversation;

        expect(suggestion?.readStates?.lastReadAt).toBe(at(5).getTime());
        expect(suggestion).not.toHaveProperty("member");
        expect(suggestion).not.toHaveProperty("mutes");
        expect(suggestion).not.toHaveProperty("systemEvents");
        expect(suggestion).not.toHaveProperty("sharedWithCircles");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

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

const seedCodingRepository = Effect.fn("test.seedCodingRepository")(function* (options: {
  conversationId: string;
  pullRequestNumber: number;
  pullRequestState: string;
}) {
  const db = yield* PrismaService;
  const sandboxId = createId();
  const repositoryId = createId();

  yield* db.memberAgentConversationCodingSandbox.create({
    data: {
      id: sandboxId,
      conversationId: options.conversationId,
      vercelSandboxName: `sandbox-${sandboxId}`,
      lastTurnAt: at(0),
      expiresAt: at(120),
    },
  });
  yield* db.memberAgentConversationCodingRepository.create({
    data: {
      id: repositoryId,
      sandboxId,
      githubInstallationId: "installation-1",
      githubRepositoryId: `repository-${repositoryId}`,
      owner: "reintersect",
      name: "reintersect",
      localPath: "/reintersect/sandbox/reintersect",
      defaultBranch: "dev",
      baseSha: "0000000000000000000000000000000000000000",
      branchName: "agent/unfinished-work",
      pullRequestNumber: options.pullRequestNumber,
      pullRequestUrl: `https://github.com/reintersect/reintersect/pull/${options.pullRequestNumber}`,
      pullRequestState: options.pullRequestState,
    },
  });

  return repositoryId;
});

const unfinishedConversations = (ctx: typeof brunoContext, since: Date) =>
  runZQL(aiQueries.unfinishedConversations.fn({ args: { since: since.getTime() }, ctx }));

describe("ai.unfinishedConversations", () => {
  it.effect(
    "returns the caller's participated root conversations, newest participation first",
    () =>
      Effect.gen(function* () {
        const earlier = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(50),
        });
        const later = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(0) });
        const stale = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(60) });
        const unvisited = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(70),
        });

        yield* seedParticipant({
          conversationId: earlier,
          memberId: BRUNO_MEMBER_ID,
          lastParticipatedAt: at(20),
        });
        yield* seedParticipant({
          conversationId: later,
          memberId: BRUNO_MEMBER_ID,
          lastParticipatedAt: at(40),
        });
        yield* seedParticipant({
          conversationId: stale,
          memberId: BRUNO_MEMBER_ID,
          lastParticipatedAt: at(5),
        });

        const rows = yield* unfinishedConversations(brunoContext, at(10));
        const ids = rows.map(({ conversationId }) => conversationId);

        expect(ids.filter((id) => id === earlier || id === later)).toStrictEqual([later, earlier]);
        expect(ids).not.toContain(stale);
        expect(ids).not.toContain(unvisited);
        expect(rows.find(({ conversationId }) => conversationId === later)?.conversation?.id).toBe(
          later,
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides another member's unshared conversation but lists one shared with the caller",
    () =>
      Effect.gen(function* () {
        const unshared = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const shared = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(0) });

        yield* grantMemberShare({ conversationId: shared, memberId: FABIA_MEMBER_ID });
        yield* seedParticipant({
          conversationId: unshared,
          memberId: FABIA_MEMBER_ID,
          lastParticipatedAt: at(10),
        });
        yield* seedParticipant({
          conversationId: shared,
          memberId: FABIA_MEMBER_ID,
          lastParticipatedAt: at(10),
        });

        const rows = yield* unfinishedConversations(fabiaContext, at(0));
        const ids = rows.map(({ conversationId }) => conversationId);
        const sharedRow = rows.find(({ conversationId }) => conversationId === shared);

        expect(ids).not.toContain(unshared);
        expect(ids).toContain(shared);
        expect(sharedRow?.conversation?.id).toBe(shared);
        expect(sharedRow?.conversation).not.toHaveProperty("sharedWithMembers");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes sub-conversations and soft-deleted conversations",
    () =>
      Effect.gen(function* () {
        const parent = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(0) });
        const child = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
          parentId: parent,
        });
        const deleted = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
          deletedAt: at(5),
        });

        yield* seedParticipant({
          conversationId: parent,
          memberId: BRUNO_MEMBER_ID,
          lastParticipatedAt: at(10),
        });
        yield* seedParticipant({
          conversationId: child,
          memberId: BRUNO_MEMBER_ID,
          lastParticipatedAt: at(10),
        });
        yield* seedParticipant({
          conversationId: deleted,
          memberId: BRUNO_MEMBER_ID,
          lastParticipatedAt: at(10),
        });

        const rows = yield* unfinishedConversations(brunoContext, at(0));
        const ids = rows.map(({ conversationId }) => conversationId);

        expect(ids).toContain(parent);
        expect(ids).not.toContain(child);
        expect(ids).not.toContain(deleted);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "relates the coding sandbox and its repositories on each conversation",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });

        yield* seedParticipant({
          conversationId,
          memberId: BRUNO_MEMBER_ID,
          lastParticipatedAt: at(10),
        });
        const repositoryId = yield* seedCodingRepository({
          conversationId,
          pullRequestNumber: 42,
          pullRequestState: "draft",
        });

        const rows = yield* unfinishedConversations(brunoContext, at(0));
        const row = rows.find((candidate) => candidate.conversationId === conversationId);

        expect(row?.conversation?.codingSandbox?.conversationId).toBe(conversationId);
        expect(row?.conversation?.codingSandbox?.repositories).toEqual([
          expect.objectContaining({
            id: repositoryId,
            pullRequestNumber: 42,
            pullRequestState: "draft",
          }),
        ]);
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

const executedByMe = (ctx: typeof brunoContext) =>
  runZQL(aiQueries.executedByMe.fn({ args: { limit: 5 }, ctx })).pipe(
    Effect.map((rows) => rows.map(({ id }) => id)),
  );

describe("ai.executedByMe", () => {
  it.effect(
    "returns the caller's own execute conversation",
    () =>
      Effect.gen(function* () {
        const executed = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
          purpose: "execute",
        });

        const ids = yield* executedByMe(brunoContext);

        expect(ids).toStrictEqual([executed]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes another member's execute conversation shared with the caller's circle",
    () =>
      Effect.gen(function* () {
        const foreign = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(0),
          purpose: "execute",
        });

        yield* grantCircleShare({ conversationId: foreign, teamId: FRENS_TEAM_ID });

        const ids = yield* executedByMe(brunoContext);
        const accessible = yield* runZQL(
          aiQueries.conversations.fn({
            args: { dir: "backward", limit: 50, start: null },
            ctx: brunoContext,
          }),
        );

        expect(accessible.map(({ id }) => id)).toContain(foreign);
        expect(ids).not.toContain(foreign);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes the caller's own chat conversation",
    () =>
      Effect.gen(function* () {
        const chat = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(0) });
        const executed = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(10),
          purpose: "execute",
        });

        const ids = yield* executedByMe(brunoContext);

        expect(ids).toContain(executed);
        expect(ids).not.toContain(chat);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "still returns the caller's execute conversation after it is soft-deleted",
    () =>
      Effect.gen(function* () {
        const deleted = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
          purpose: "execute",
          deletedAt: at(5),
        });

        const ids = yield* executedByMe(brunoContext);

        expect(ids).toStrictEqual([deleted]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const anyExecuteVisible = (ctx: typeof brunoContext) =>
  runZQL(aiQueries.anyExecuteVisible.fn({ args: { limit: 5 }, ctx })).pipe(
    Effect.map((rows) => rows.map(({ id }) => id)),
  );

describe("ai.anyExecuteVisible", () => {
  it.effect(
    "returns another member's execute conversation shared with the caller's circle",
    () =>
      Effect.gen(function* () {
        const foreign = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(0),
          purpose: "execute",
        });

        yield* grantCircleShare({ conversationId: foreign, teamId: FRENS_TEAM_ID });

        const ids = yield* anyExecuteVisible(brunoContext);

        expect(ids).toContain(foreign);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes an execute conversation the caller neither owns nor was shared",
    () =>
      Effect.gen(function* () {
        const foreign = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(0),
          purpose: "execute",
        });
        const mine = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(10),
          purpose: "execute",
        });

        const ids = yield* anyExecuteVisible(brunoContext);

        expect(ids).toContain(mine);
        expect(ids).not.toContain(foreign);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes an accessible chat conversation",
    () =>
      Effect.gen(function* () {
        const chat = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(0) });
        const executed = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(10),
          purpose: "execute",
        });

        const ids = yield* anyExecuteVisible(brunoContext);

        expect(ids).toContain(executed);
        expect(ids).not.toContain(chat);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

interface SeedDraftFileOptions {
  conversationId: string;
  memberId: string;
  createdAt: Date;
  status: "Pending" | "Uploaded" | "Cancelled";
}

const seedDraftFile = Effect.fn("test.seedDraftFile")(function* ({
  conversationId,
  memberId,
  createdAt,
  status,
}: SeedDraftFileOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.fileUpload.create({
    data: {
      id,
      fileName: `${id}.png`,
      mimeType: "image/png",
      fileSize: 2048,
      memberId,
      bucket: "test-fixtures",
      objectUrl: `https://placehold.co/${id}.png`,
      status,
      agentAttachmentSource: "Picker",
      agentConversationId: conversationId,
      createdAt,
    },
  });

  return id;
});

interface LinkFileToUserMessageOptions {
  conversationId: string;
  fileUploadId: string;
}

const linkFileToUserMessage = Effect.fn("test.linkFileToUserMessage")(function* ({
  conversationId,
  fileUploadId,
}: LinkFileToUserMessageOptions) {
  const db = yield* PrismaService;
  const messageId = createId();

  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: messageId,
      conversationId,
      authorId: BRUNO_MEMBER_ID,
      content: { type: "doc", content: [] } as PrismaJson.TiptapDocument,
    },
  });
  yield* db.memberAgentConversationAttachment.create({
    data: {
      id: createId(),
      fileUploadId,
      userMessageId: messageId,
      position: 0,
    },
  });
});

const queuedAttachments = (conversationId: string, ctx: typeof brunoContext) =>
  runZQL(aiQueries.queuedMessageAttachments.fn({ args: { conversationId }, ctx }));

describe("ai.queuedMessageAttachments", () => {
  it.effect(
    "returns the conversation's draft files oldest first",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const newer = yield* seedDraftFile({
          conversationId,
          memberId: BRUNO_MEMBER_ID,
          createdAt: at(10),
          status: "Uploaded",
        });
        const oldest = yield* seedDraftFile({
          conversationId,
          memberId: BRUNO_MEMBER_ID,
          createdAt: at(0),
          status: "Pending",
        });

        const rows = yield* queuedAttachments(conversationId, brunoContext);

        expect(rows.map(({ id }) => id)).toStrictEqual([oldest, newer]);
        expect(rows[0]).toMatchObject({
          agentAttachmentSource: "Picker",
          fileName: `${oldest}.png`,
          fileSize: 2048,
          memberId: BRUNO_MEMBER_ID,
          mimeType: "image/png",
          status: "Pending",
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves the same files to a grantee and nothing to a bystander",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const fileId = yield* seedDraftFile({
          conversationId,
          memberId: BRUNO_MEMBER_ID,
          createdAt: at(0),
          status: "Pending",
        });

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID });

        const grantee = yield* queuedAttachments(conversationId, fabiaContext);
        const bystander = yield* queuedAttachments(conversationId, austinContext);

        expect(grantee.map(({ id }) => id)).toStrictEqual([fileId]);
        expect(bystander).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a file already attached to a message",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const committed = yield* seedDraftFile({
          conversationId,
          memberId: BRUNO_MEMBER_ID,
          createdAt: at(0),
          status: "Uploaded",
        });
        const draft = yield* seedDraftFile({
          conversationId,
          memberId: BRUNO_MEMBER_ID,
          createdAt: at(10),
          status: "Uploaded",
        });

        yield* linkFileToUserMessage({ conversationId, fileUploadId: committed });

        const rows = yield* queuedAttachments(conversationId, brunoContext);

        expect(rows.map(({ id }) => id)).toStrictEqual([committed, draft]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "omits a file drafted against another conversation",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const otherConversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(10),
        });
        const mine = yield* seedDraftFile({
          conversationId,
          memberId: BRUNO_MEMBER_ID,
          createdAt: at(0),
          status: "Pending",
        });
        const foreign = yield* seedDraftFile({
          conversationId: otherConversationId,
          memberId: BRUNO_MEMBER_ID,
          createdAt: at(5),
          status: "Pending",
        });

        const rows = yield* queuedAttachments(conversationId, brunoContext);

        expect(rows.map(({ id }) => id)).toContain(mine);
        expect(rows.map(({ id }) => id)).not.toContain(foreign);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "omits a cancelled file",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const cancelled = yield* seedDraftFile({
          conversationId,
          memberId: BRUNO_MEMBER_ID,
          createdAt: at(0),
          status: "Cancelled",
        });
        const pending = yield* seedDraftFile({
          conversationId,
          memberId: BRUNO_MEMBER_ID,
          createdAt: at(10),
          status: "Pending",
        });

        const rows = yield* queuedAttachments(conversationId, brunoContext);

        expect(rows.map(({ id }) => id)).toStrictEqual([pending]);
        expect(rows.map(({ id }) => id)).not.toContain(cancelled);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai.conversationsByIds", () => {
  const byIds = (ctx: { memberId: string; orgId: string; userId: string }, ids: string[]) =>
    runZQL(aiQueries.conversationsByIds.fn({ args: { ids }, ctx }));

  it.effect(
    "returns the conversations the caller owns or has been shared",
    () =>
      Effect.gen(function* () {
        const owned = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(1),
        });
        const shared = yield* seedConversation({
          memberId: AUSTIN_MEMBER_ID,
          lastMessageAt: at(2),
        });
        yield* grantMemberShare({ conversationId: shared, memberId: BRUNO_MEMBER_ID });

        const rows = yield* byIds(brunoContext, [owned, shared]);

        expect(rows.map(({ id }) => id).sort()).toStrictEqual([owned, shared].sort());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides a conversation from a member it was never shared with",
    () =>
      Effect.gen(function* () {
        const owned = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(1),
        });

        expect(yield* byIds(fabiaContext, [owned])).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides a conversation from a member of another workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const owned = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(1),
        });
        const outsider = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID },
        });

        const rows = yield* byIds(
          { memberId: outsider.id, orgId: SANDBOX_ORG_ID, userId: outsider.userId },
          [owned],
        );

        expect(rows).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides a circle-shared conversation once the membership is deactivated",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const shared = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(1),
        });
        yield* grantCircleShare({ conversationId: shared, teamId: FRENS_TEAM_ID });

        expect((yield* byIds(austinContext, [shared])).map(({ id }) => id)).toStrictEqual([shared]);

        yield* db.teamMember.updateMany({
          where: { memberId: AUSTIN_MEMBER_ID, teamId: FRENS_TEAM_ID },
          data: { disabled: true },
        });

        expect(yield* byIds(austinContext, [shared])).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
