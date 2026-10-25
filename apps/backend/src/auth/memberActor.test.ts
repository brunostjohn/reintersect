import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { PersonNotFound, Persons, Voiceprints } from "@reintersect/effect/services";
import { Effect, Exit, Layer } from "effect";
import { createServerTestLayer, MockConfigProvider } from "#__test__/index";
import { ensureMemberActor, ensureMemberIdentity } from "#auth/memberActor";

const IdentityTestLayer = Persons.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Voiceprints.DefaultWithoutDependencies),
  Layer.provideMerge(createServerTestLayer({ seed: false })),
);

const FailingPersonsTestLayer = Layer.succeed(Persons, {
  ensureMemberPerson: (memberId: string) =>
    Effect.fail(new PersonNotFound({ memberId, message: "Member not found" })),
} as unknown as Persons).pipe(Layer.provideMerge(createServerTestLayer({ seed: false })));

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

describe("auth.ensureMemberIdentity", () => {
  it.effect(
    "gives a new member an actor and a member person",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const member = yield* createMember;

        yield* ensureMemberIdentity(member);
        yield* ensureMemberIdentity(member);

        const actors = yield* db.actor.count({ where: { memberId: member.id } });
        const persons = yield* db.person.findMany({ where: { memberId: member.id } });

        expect(actors).toBe(1);
        expect(persons).toHaveLength(1);
        expect(persons[0]).toMatchObject({
          kind: "member",
          memberId: member.id,
          organizationId: member.organizationId,
          name: "Ada Owner",
        });
      },
      Effect.provide(IdentityTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps signup going when the member's person can't be made",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const member = yield* createMember;
        const result = yield* ensureMemberIdentity(member).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.void);
        expect(yield* db.actor.count({ where: { memberId: member.id } })).toBe(1);
      },
      Effect.provide(FailingPersonsTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
