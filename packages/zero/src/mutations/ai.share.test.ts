import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { NoActionsOnYourselfException, NotAllowedException } from "#effect/errors";
import { aiShareClientMutators } from "#mutations/ai.share";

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

const seedConversation = Effect.fn("test.seedConversation")(function* (memberId: string) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId,
      organizationId: REINTERSECT_ORG_ID,
      title: "New Chat",
    },
  });

  return id;
});

const layer = () => createAllDbsLayer({ seed: true });

describe("[zero.client] ai share mutators", () => {
  it.effect(
    "lets the owner grant a member and re-adding stays idempotent",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

      const first = yield* runMutator(aiShareClientMutators.addMemberShare, {
        args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
        ctx: brunoContext,
      }).pipe(Effect.exit);
      const second = yield* runMutator(aiShareClientMutators.addMemberShare, {
        args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
        ctx: brunoContext,
      }).pipe(Effect.exit);

      expect(first).toStrictEqual(Exit.succeed(undefined));
      expect(second).toStrictEqual(Exit.succeed(undefined));

      const grants = yield* db.sharedMemberToMemberAgentConversation.findMany({
        where: { conversationId },
      });

      expect(grants).toHaveLength(1);
      expect(grants[0]).toMatchObject({
        memberId: FABIA_MEMBER_ID,
        permission: "readWrite",
        grantedById: BRUNO_MEMBER_ID,
      });
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects grant management from anyone but the owner",
    Effect.fn(function* () {
      const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

      const result = yield* runMutator(aiShareClientMutators.addMemberShare, {
        args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
        ctx: fabiaContext,
      }).pipe(Effect.exit);

      expect(result).toStrictEqual(
        Exit.fail(
          new NotAllowedException({
            message: "Only the owner can manage sharing for this conversation.",
          }),
        ),
      );
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects sharing with yourself",
    Effect.fn(function* () {
      const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

      const result = yield* runMutator(aiShareClientMutators.addMemberShare, {
        args: { id: createId(), conversationId, memberId: BRUNO_MEMBER_ID },
        ctx: brunoContext,
      }).pipe(Effect.exit);

      expect(result).toStrictEqual(
        Exit.fail(
          new NoActionsOnYourselfException({
            message: "You already have access to this conversation.",
          }),
        ),
      );
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects cross-workspace and deactivated grantees",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);
      const sandboxMemberId = createId();

      yield* db.member.create({
        data: {
          id: sandboxMemberId,
          organizationId: SANDBOX_ORG_ID,
          userId: BRUNO_USER_ID,
          role: "member",
        },
      });
      yield* db.member.update({
        where: { id: FABIA_MEMBER_ID },
        data: { deactivated: true },
      });

      const crossOrg = yield* runMutator(aiShareClientMutators.addMemberShare, {
        args: { id: createId(), conversationId, memberId: sandboxMemberId },
        ctx: brunoContext,
      }).pipe(Effect.exit);
      const deactivated = yield* runMutator(aiShareClientMutators.addMemberShare, {
        args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
        ctx: brunoContext,
      }).pipe(Effect.exit);

      const rejection = Exit.fail(
        new NotAllowedException({ message: "This member is not part of this workspace." }),
      );

      expect(crossOrg).toStrictEqual(rejection);
      expect(deactivated).toStrictEqual(rejection);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "lets the owner share with their own circle but not a foreign one",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

      const own = yield* runMutator(aiShareClientMutators.addCircleShare, {
        args: { id: createId(), conversationId, teamId: FRENS_TEAM_ID },
        ctx: brunoContext,
      }).pipe(Effect.exit);
      const foreign = yield* runMutator(aiShareClientMutators.addCircleShare, {
        args: { id: createId(), conversationId, teamId: FABIA_TEAM_ID },
        ctx: brunoContext,
      }).pipe(Effect.exit);

      expect(own).toStrictEqual(Exit.succeed(undefined));
      expect(foreign).toStrictEqual(
        Exit.fail(
          new NotAllowedException({
            message: "You can only share with circles you belong to in this workspace.",
          }),
        ),
      );

      const grants = yield* db.sharedCircleToMemberAgentConversation.findMany({
        where: { conversationId },
      });

      expect(grants.map(({ teamId }) => teamId)).toStrictEqual([FRENS_TEAM_ID]);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "removes grants owner-only and tolerates removing a missing grant",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

      yield* runMutator(aiShareClientMutators.addMemberShare, {
        args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
        ctx: brunoContext,
      });

      const foreign = yield* runMutator(aiShareClientMutators.removeMemberShare, {
        args: { conversationId, memberId: FABIA_MEMBER_ID },
        ctx: fabiaContext,
      }).pipe(Effect.exit);

      expect(foreign).toStrictEqual(
        Exit.fail(
          new NotAllowedException({
            message: "Only the owner can manage sharing for this conversation.",
          }),
        ),
      );

      const removed = yield* runMutator(aiShareClientMutators.removeMemberShare, {
        args: { conversationId, memberId: FABIA_MEMBER_ID },
        ctx: brunoContext,
      }).pipe(Effect.exit);
      const again = yield* runMutator(aiShareClientMutators.removeMemberShare, {
        args: { conversationId, memberId: FABIA_MEMBER_ID },
        ctx: brunoContext,
      }).pipe(Effect.exit);

      expect(removed).toStrictEqual(Exit.succeed(undefined));
      expect(again).toStrictEqual(Exit.succeed(undefined));

      const grants = yield* db.sharedMemberToMemberAgentConversation.findMany({
        where: { conversationId },
      });

      expect(grants).toStrictEqual([]);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "leave deletes the caller's grant and participant row but rejects the owner",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

      yield* runMutator(aiShareClientMutators.addMemberShare, {
        args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
        ctx: brunoContext,
      });
      yield* db.memberAgentConversationParticipant.create({
        data: {
          id: createId(),
          conversationId,
          memberId: FABIA_MEMBER_ID,
          lastParticipatedAt: new Date(),
        },
      });

      const left = yield* runMutator(aiShareClientMutators.leaveSharedConversation, {
        args: { conversationId },
        ctx: fabiaContext,
      }).pipe(Effect.exit);
      const ownerLeave = yield* runMutator(aiShareClientMutators.leaveSharedConversation, {
        args: { conversationId },
        ctx: brunoContext,
      }).pipe(Effect.exit);

      expect(left).toStrictEqual(Exit.succeed(undefined));
      expect(ownerLeave).toStrictEqual(
        Exit.fail(
          new NotAllowedException({
            message: "The owner can't leave their own conversation.",
          }),
        ),
      );

      const grants = yield* db.sharedMemberToMemberAgentConversation.findMany({
        where: { conversationId },
      });
      const participants = yield* db.memberAgentConversationParticipant.findMany({
        where: { conversationId, memberId: FABIA_MEMBER_ID },
      });

      expect(grants).toStrictEqual([]);
      expect(participants).toStrictEqual([]);
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );
});
