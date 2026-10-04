import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect } from "effect";
import { resolvePromotionAuthor } from "#chatImport/authorResolver";

const IMPORT_ID = "chat-import-authors";

const testLayer = createAllDbsLayer({ seed: true });

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      provider: "slack",
      source: "export",
    },
  });
  yield* db.user.create({
    data: {
      id: "slack-author-user",
      email: "ada@example.test",
      emailVerified: true,
      name: "Ada Lovelace",
    },
  });
  yield* db.member.create({
    data: {
      id: "slack-author-member",
      organizationId: REINTERSECT_ORG_ID,
      userId: "slack-author-user",
      role: "member",
    },
  });

  yield* db.chatImportPerson.createMany({
    data: [
      {
        id: "person-member",
        importId: IMPORT_ID,
        sourceUserId: "U_MEMBER",
        displayName: "ada",
        matchedUserId: "slack-author-user",
        matchedMemberId: "slack-author-member",
        inviteDecision: "existing",
      },
      {
        id: "person-guest",
        importId: IMPORT_ID,
        sourceUserId: "U_GUEST",
        displayName: "Grace",
        avatarUrl: "https://avatars.slack-edge.com/grace.png",
        inviteDecision: "skip",
      },
    ],
  });
});

describe("resolvePromotionAuthor", () => {
  it.effect("uses the member actor and creates it when the backfill missed the member", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      const member = yield* db.chatImportPerson.findUniqueOrThrow({
        where: { id: "person-member" },
      });
      const first = yield* resolvePromotionAuthor(member);
      const second = yield* resolvePromotionAuthor(member);
      const actor = yield* db.actor.findUniqueOrThrow({ where: { id: "slack-author-member" } });

      expect([first, second]).toEqual([
        { authorId: "slack-author-member" },
        { authorId: "slack-author-member" },
      ]);
      expect(actor).toMatchObject({ kind: "member", memberId: "slack-author-member" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("creates one imported actor per person, even from a stale read", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      const guest = yield* db.chatImportPerson.findUniqueOrThrow({
        where: { id: "person-guest" },
      });
      const first = yield* resolvePromotionAuthor(guest);
      const stale = yield* resolvePromotionAuthor(guest);
      const person = yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: guest.id } });
      const fresh = yield* resolvePromotionAuthor(person);
      const actors = yield* db.actor.findMany({
        where: { kind: "imported", displayName: "Grace" },
      });

      expect(stale).toEqual(first);
      expect(fresh).toEqual(first);
      expect(person.actorId).toBe(first.authorId);
      expect(actors).toHaveLength(1);
      expect(actors[0]).toMatchObject({
        id: first.authorId,
        memberId: null,
        avatarUrl: "https://avatars.slack-edge.com/grace.png",
      });
    }).pipe(Effect.provide(testLayer)),
  );
});
