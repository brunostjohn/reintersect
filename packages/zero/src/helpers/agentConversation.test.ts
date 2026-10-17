import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Array, Effect, Order } from "effect";
import { createAllDbsLayer, queryJoins, runZQL } from "#__test__/index";
import { builder } from "#builder";
import {
  accessibleAgentConversation,
  accessibleAgentConversationById,
  accessibleAgentTranscriptById,
  accessibleNarrowedAgentConversation,
  ownedAgentConversation,
  writableAgentConversation,
} from "#helpers/index";

const brunoCtx = { memberId: BRUNO_MEMBER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID };
const austinCtx = { memberId: AUSTIN_MEMBER_ID };

interface SeededConversations {
  brunoConversationId: string;
  austinConversationId: string;
}

const seedConversations = Effect.fn("test.seedConversations")(function* () {
  const db = yield* PrismaService;
  const brunoConversationId = createId();
  const austinConversationId = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id: brunoConversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Bruno's chat",
    },
  });
  yield* db.memberAgentConversation.create({
    data: {
      id: austinConversationId,
      memberId: AUSTIN_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Austin's chat",
    },
  });

  return { brunoConversationId, austinConversationId } satisfies SeededConversations;
});

const grantMember = Effect.fn("test.grantMember")(function* (options: {
  conversationId: string;
  memberId: string;
  permission?: "read" | "readWrite";
}) {
  const db = yield* PrismaService;

  yield* db.sharedMemberToMemberAgentConversation.create({
    data: {
      id: createId(),
      conversationId: options.conversationId,
      memberId: options.memberId,
      permission: options.permission ?? "readWrite",
      grantedById: BRUNO_MEMBER_ID,
    },
  });
});

const grantCircle = Effect.fn("test.grantCircle")(function* (options: {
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

const accessibleIds = (ctx: { memberId: string }) =>
  runZQL(accessibleAgentConversation(ctx)(builder.memberAgentConversation)).pipe(
    Effect.map((rows) => rows.map(({ id }) => id)),
  );

const writableIds = (ctx: { memberId: string }) =>
  runZQL(writableAgentConversation(ctx)(builder.memberAgentConversation)).pipe(
    Effect.map((rows) => rows.map(({ id }) => id)),
  );

const accessibleByIdIds = (ctx: { memberId: string }, conversationId: string) =>
  runZQL(
    accessibleAgentConversationById(ctx, conversationId)(builder.memberAgentConversation),
  ).pipe(Effect.map((rows) => rows.map(({ id }) => id)));

const ownedIds = (ctx: { memberId: string }) =>
  runZQL(ownedAgentConversation(ctx)(builder.memberAgentConversation)).pipe(
    Effect.map((rows) => rows.map(({ id }) => id)),
  );

const layer = () => createAllDbsLayer({ seed: true });

describe("accessibleAgentConversation", () => {
  it.effect(
    "shows owners their own conversations and nothing else",
    Effect.fn(function* () {
      const { brunoConversationId, austinConversationId } = yield* seedConversations();

      const ids = yield* accessibleIds(brunoCtx);

      expect(ids).toContain(brunoConversationId);
      expect(ids).not.toContain(austinConversationId);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "shows a direct member grantee the shared conversation only",
    Effect.fn(function* () {
      const { brunoConversationId, austinConversationId } = yield* seedConversations();

      yield* grantMember({ conversationId: brunoConversationId, memberId: FABIA_MEMBER_ID });

      const fabiaIds = yield* accessibleIds(fabiaCtx);
      const austinIds = yield* accessibleIds(austinCtx);

      expect(fabiaIds).toContain(brunoConversationId);
      expect(fabiaIds).not.toContain(austinConversationId);
      expect(austinIds).not.toContain(brunoConversationId);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "shows circle members a circle-shared conversation, excluding non-members",
    Effect.fn(function* () {
      const { brunoConversationId } = yield* seedConversations();

      yield* grantCircle({ conversationId: brunoConversationId, teamId: FRENS_TEAM_ID });

      const austinIds = yield* accessibleIds(austinCtx);
      const fabiaIds = yield* accessibleIds(fabiaCtx);

      expect(austinIds).toContain(brunoConversationId);
      expect(fabiaIds).not.toContain(brunoConversationId);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "drops circle-derived access for disabled circle memberships",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const { brunoConversationId } = yield* seedConversations();

      yield* grantCircle({ conversationId: brunoConversationId, teamId: FRENS_TEAM_ID });
      yield* db.teamMember.updateMany({
        where: { teamId: FRENS_TEAM_ID, memberId: AUSTIN_MEMBER_ID },
        data: { disabled: true },
      });

      const austinIds = yield* accessibleIds(austinCtx);

      expect(austinIds).not.toContain(brunoConversationId);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "drops direct access for deactivated members through the circle path only",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const { brunoConversationId } = yield* seedConversations();

      yield* grantCircle({ conversationId: brunoConversationId, teamId: FRENS_TEAM_ID });
      yield* db.member.update({
        where: { id: AUSTIN_MEMBER_ID },
        data: { deactivated: true },
      });

      const austinIds = yield* accessibleIds(austinCtx);

      expect(austinIds).not.toContain(brunoConversationId);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "hides deleted conversations from grantees",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const { brunoConversationId } = yield* seedConversations();

      yield* grantMember({ conversationId: brunoConversationId, memberId: FABIA_MEMBER_ID });
      yield* db.memberAgentConversation.update({
        where: { id: brunoConversationId },
        data: { deletedAt: new Date() },
      });

      const fabiaIds = yield* accessibleIds(fabiaCtx);

      expect(fabiaIds).not.toContain(brunoConversationId);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "revoking a grant removes access immediately",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const { brunoConversationId } = yield* seedConversations();

      yield* grantMember({ conversationId: brunoConversationId, memberId: FABIA_MEMBER_ID });
      yield* db.sharedMemberToMemberAgentConversation.deleteMany({
        where: { conversationId: brunoConversationId, memberId: FABIA_MEMBER_ID },
      });

      const fabiaIds = yield* accessibleIds(fabiaCtx);

      expect(fabiaIds).not.toContain(brunoConversationId);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );
});

const relatedIds = (ctx: typeof brunoCtx) =>
  runZQL(accessibleNarrowedAgentConversation(ctx)(builder.memberAgentConversation)).pipe(
    Effect.map((rows) =>
      Array.sort(
        Array.map(rows, ({ id }) => id),
        Order.string,
      ),
    ),
  );

describe("accessibleNarrowedAgentConversation", () => {
  it("keeps every join of both share arms conversation-driven", () => {
    const joins = queryJoins(
      accessibleNarrowedAgentConversation(brunoCtx)(builder.memberAgentConversation),
    );
    const flipAt = (path: string) => joins.find((join) => join.path === path)?.flip;

    expect(flipAt("memberAgentConversation>sharedWithMembers")).toBe(false);
    expect(flipAt("memberAgentConversation>sharedWithCircles")).toBe(false);
    expect(flipAt("memberAgentConversation>sharedWithCircles>team")).toBe(false);
    expect(flipAt("memberAgentConversation>sharedWithCircles>team>teamMembers")).toBe(false);
  });

  it.effect(
    "grants exactly what the planned check grants",
    Effect.fn(function* () {
      const { brunoConversationId, austinConversationId } = yield* seedConversations();

      yield* grantMember({
        conversationId: brunoConversationId,
        memberId: FABIA_MEMBER_ID,
        permission: "read",
      });
      yield* grantCircle({ conversationId: austinConversationId, teamId: FRENS_TEAM_ID });

      yield* Effect.forEach(
        [brunoCtx, fabiaCtx, austinCtx],
        (ctx) =>
          Effect.gen(function* () {
            const planned = yield* accessibleIds(ctx);

            expect(yield* relatedIds(ctx)).toEqual(Array.sort(planned, Order.string));
          }),
        { discard: true },
      );
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );
});

describe("accessibleAgentConversationById", () => {
  it("keeps every grant join of the pinned conversation conversation-driven", () => {
    const byId = queryJoins(
      accessibleAgentConversationById(brunoCtx, "conversation-1")(builder.memberAgentConversation),
    );
    const transcript = queryJoins(
      accessibleAgentTranscriptById(brunoCtx, "conversation-1")(builder.memberAgentConversation),
    );
    const joinAt = (joins: typeof byId, path: string) => joins.find((join) => join.path === path);

    for (const joins of [byId, transcript]) {
      expect(joinAt(joins, "memberAgentConversation>sharedWithMembers")).toMatchObject({
        scalar: true,
      });
      expect(joinAt(joins, "memberAgentConversation>sharedWithCircles")?.flip).toBe(false);
      expect(joinAt(joins, "memberAgentConversation>sharedWithCircles>team")?.flip).toBe(false);
      expect(
        joinAt(joins, "memberAgentConversation>sharedWithCircles>team>teamMembers")?.flip,
      ).toBe(false);
    }

    expect(joinAt(transcript, "memberAgentConversation>parent")?.flip).toBe(false);
    expect(joinAt(transcript, "memberAgentConversation>parent>sharedWithMembers")?.flip).toBe(
      false,
    );
    expect(
      joinAt(transcript, "memberAgentConversation>parent>sharedWithCircles>team>teamMembers")?.flip,
    ).toBe(false);
  });

  it.effect(
    "resolves the pinned conversation for grantees who hold grants elsewhere too",
    Effect.fn(function* () {
      const { brunoConversationId, austinConversationId } = yield* seedConversations();

      yield* grantMember({ conversationId: brunoConversationId, memberId: FABIA_MEMBER_ID });
      yield* grantMember({ conversationId: austinConversationId, memberId: FABIA_MEMBER_ID });
      yield* grantMember({ conversationId: brunoConversationId, memberId: AUSTIN_MEMBER_ID });

      const fabiaIds = yield* accessibleByIdIds(fabiaCtx, brunoConversationId);
      const austinIds = yield* accessibleByIdIds(austinCtx, brunoConversationId);

      expect(fabiaIds).toEqual([brunoConversationId]);
      expect(austinIds).toEqual([brunoConversationId]);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "serves circle grantees and zero rows to non-grantees",
    Effect.fn(function* () {
      const { brunoConversationId } = yield* seedConversations();

      yield* grantCircle({ conversationId: brunoConversationId, teamId: FRENS_TEAM_ID });

      const austinIds = yield* accessibleByIdIds(austinCtx, brunoConversationId);
      const fabiaIds = yield* accessibleByIdIds(fabiaCtx, brunoConversationId);

      expect(austinIds).toEqual([brunoConversationId]);
      expect(fabiaIds).toEqual([]);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );
});

describe("writableAgentConversation", () => {
  it.effect(
    "excludes read-tier grants that accessible still includes",
    Effect.fn(function* () {
      const { brunoConversationId } = yield* seedConversations();

      yield* grantMember({
        conversationId: brunoConversationId,
        memberId: FABIA_MEMBER_ID,
        permission: "read",
      });

      const readable = yield* accessibleIds(fabiaCtx);
      const writable = yield* writableIds(fabiaCtx);

      expect(readable).toContain(brunoConversationId);
      expect(writable).not.toContain(brunoConversationId);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "includes full grants for direct and circle grantees",
    Effect.fn(function* () {
      const { brunoConversationId } = yield* seedConversations();

      yield* grantMember({ conversationId: brunoConversationId, memberId: FABIA_MEMBER_ID });
      yield* grantCircle({ conversationId: brunoConversationId, teamId: FRENS_TEAM_ID });

      const fabiaIds = yield* writableIds(fabiaCtx);
      const austinIds = yield* writableIds(austinCtx);

      expect(fabiaIds).toContain(brunoConversationId);
      expect(austinIds).toContain(brunoConversationId);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );
});

describe("ownedAgentConversation", () => {
  it.effect(
    "never includes conversations the caller only has grants on",
    Effect.fn(function* () {
      const { brunoConversationId } = yield* seedConversations();

      yield* grantMember({ conversationId: brunoConversationId, memberId: FABIA_MEMBER_ID });

      const fabiaIds = yield* ownedIds(fabiaCtx);
      const brunoIds = yield* ownedIds(brunoCtx);

      expect(fabiaIds).not.toContain(brunoConversationId);
      expect(brunoIds).toContain(brunoConversationId);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );
});
