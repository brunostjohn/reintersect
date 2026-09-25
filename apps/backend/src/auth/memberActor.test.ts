import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { createServerTestLayer, MockConfigProvider } from "#__test__/index";
import { ensureMemberActor } from "#auth/memberActor";

const createMember = Effect.gen(function* () {
  const db = yield* PrismaService;

  const userId = createId();
  const organizationId = createId();

  yield* db.user.create({
    data: { id: userId, name: "Ada Owner", email: `${userId}@example.com`, emailVerified: true },
  });
  yield* db.organization.create({
    data: { id: organizationId, name: "Northwind", slug: organizationId },
  });

  return yield* db.member.create({
    data: { id: createId(), organizationId, userId, role: "owner" },
  });
});

describe("auth.ensureMemberActor", () => {
  it.effect(
    "creates a member actor that shares the member id",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const member = yield* createMember;

        yield* ensureMemberActor(member);

        const actors = yield* db.actor.findMany({ where: { memberId: member.id } });

        expect(actors).toHaveLength(1);
        expect(actors[0]).toMatchObject({ id: member.id, kind: "member", memberId: member.id });
      },
      Effect.provide(createServerTestLayer({ seed: false })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps one actor when called twice",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const member = yield* createMember;

        yield* ensureMemberActor(member);
        yield* ensureMemberActor(member);

        const count = yield* db.actor.count({ where: { memberId: member.id } });

        expect(count).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: false })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
