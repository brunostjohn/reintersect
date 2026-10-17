import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  agentConversationAccessibleBy,
  agentConversationWritableBy,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";

const TEST_LAYER = createAllDbsLayer({ seed: true });

const BRUNO = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };
const FABIA = { memberId: FABIA_MEMBER_ID, userId: FABIA_USER_ID, orgId: REINTERSECT_ORG_ID };
const AUSTIN = { memberId: AUSTIN_MEMBER_ID, userId: AUSTIN_USER_ID, orgId: REINTERSECT_ORG_ID };

const seedSubagent = Effect.gen(function* () {
  const db = yield* PrismaService;

  const parent = yield* db.memberAgentConversation.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      conversationType: "claudeCode",
      sharedWithMembers: { create: { memberId: FABIA_MEMBER_ID, permission: "readWrite" } },
    },
    select: { id: true },
  });
  const child = yield* db.memberAgentConversation.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      conversationType: "claudeCode",
      parentId: parent.id,
      sharedWithMembers: { create: { memberId: AUSTIN_MEMBER_ID, permission: "readWrite" } },
    },
    select: { id: true },
  });

  return { parentId: parent.id, childId: child.id };
});

const idsWhere = (ids: ReadonlyArray<string>, where: object) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberAgentConversation.findMany({
      where: { id: { in: [...ids] }, AND: [where] },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    }),
  ).pipe(Effect.map((rows) => rows.map(({ id }) => id)));

describe("agent conversation access", () => {
  it.effect("serves a subagent conversation through no backend route, only its parent", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { parentId, childId } = yield* seedSubagent;
      const ids = [parentId, childId];

      expect(yield* idsWhere(ids, agentConversationAccessibleBy(BRUNO))).toStrictEqual([parentId]);
      expect(yield* idsWhere(ids, agentConversationAccessibleBy(FABIA))).toStrictEqual([parentId]);
      expect(yield* idsWhere(ids, agentConversationAccessibleBy(AUSTIN))).toStrictEqual([]);
      expect(yield* idsWhere(ids, agentConversationWritableBy(BRUNO))).toStrictEqual([parentId]);
      expect(yield* idsWhere(ids, agentConversationWritableBy(FABIA))).toStrictEqual([parentId]);

      yield* db.memberAgentConversation.update({
        where: { id: parentId },
        data: { deletedAt: new Date() },
      });

      expect(yield* idsWhere(ids, agentConversationAccessibleBy(BRUNO))).toStrictEqual([]);
    }).pipe(Effect.provide(TEST_LAYER)),
  );
});
