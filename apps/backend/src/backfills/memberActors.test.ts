import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Order, pipe } from "effect";
import { createServerTestLayer, MockConfigProvider } from "#__test__/index";
import { backfillMemberActors } from "#backfills/memberActors";

const JOINED_AT = new Date("2025-03-04T05:06:07.000Z");

describe("member actor backfill", () => {
  it.effect(
    "creates actors only for members missing one and is idempotent",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const organizationId = createId();
        const people = Array.makeBy(3, () => ({ memberId: createId(), userId: createId() }));
        const existing = Array.headNonEmpty(people);
        const missingIds = pipe(
          Array.tailNonEmpty(people),
          Array.map(({ memberId }) => memberId),
          Array.sort(Order.string),
        );

        yield* db.organization.create({
          data: { id: organizationId, name: "Northwind", slug: organizationId },
        });
        yield* db.user.createMany({
          data: pipe(
            people,
            Array.map(({ userId }) => ({
              id: userId,
              name: "Ada",
              email: `${userId}@example.com`,
              emailVerified: true,
            })),
          ),
        });
        yield* db.member.createMany({
          data: pipe(
            people,
            Array.map(({ memberId, userId }) => ({
              id: memberId,
              organizationId,
              userId,
              role: "member",
              createdAt: JOINED_AT,
            })),
          ),
        });
        yield* db.actor.create({
          data: { id: existing.memberId, kind: "member", memberId: existing.memberId },
        });

        const actorsBefore = yield* db.actor.count({});

        const first = yield* backfillMemberActors;
        const created = yield* db.actor.findMany({
          where: { memberId: { in: missingIds } },
          select: { id: true, kind: true, memberId: true, createdAt: true },
          orderBy: { id: "asc" },
        });
        const actorsAfterFirst = yield* db.actor.count({});

        const second = yield* backfillMemberActors;
        const actorsAfterSecond = yield* db.actor.count({});
        const membersWithoutActor = yield* db.member.count({ where: { actor: null } });

        expect(first).toEqual({ scanned: 2, created: 2 });
        expect(actorsAfterFirst).toBe(actorsBefore + 2);
        expect(created).toEqual(
          pipe(
            missingIds,
            Array.map((id) => ({ id, kind: "member", memberId: id, createdAt: JOINED_AT })),
          ),
        );
        expect(second).toEqual({ scanned: 0, created: 0 });
        expect(actorsAfterSecond).toBe(actorsAfterFirst);
        expect(membersWithoutActor).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: false })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
