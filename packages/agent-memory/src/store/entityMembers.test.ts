import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMORY_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { linkMemberEntities } from "./entityMembers";

const WORKSPACE_SCOPE_KEY = `workspace:${REINTERSECT_ORG_ID}`;

const seedMember = (id: string, name: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.member.create({
      data: {
        id,
        organization: { connect: { id: REINTERSECT_ORG_ID } },
        role: "member",
        user: {
          create: {
            id: `user-${id}`,
            name,
            email: `${id}@example.invalid`,
            emailVerified: true,
            firstName: name,
          },
        },
      },
      select: { id: true },
    }),
  );

const seedPerson = (name: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemoryEntity.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        scopeKey: WORKSPACE_SCOPE_KEY,
        memoryId: BRUNO_MEMORY_ID,
        name,
        normalizedName: name.toLowerCase(),
        type: "person",
      },
      select: { id: true },
    }),
  );

const personRow = (name: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemoryEntity.findFirstOrThrow({
      where: { organizationId: REINTERSECT_ORG_ID, normalizedName: name.toLowerCase() },
      select: { memberId: true },
    }),
  );

describe("linkMemberEntities", () => {
  it.effect(
    "gives a person entity the member who joined under that name, and leaves an ambiguous name alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedMember("member-priya", "Priya Natarajan");
        yield* seedMember("member-sam-1", "Sam Okafor");
        yield* seedMember("member-sam-2", "Sam Okafor");
        yield* seedPerson("Priya Natarajan");
        yield* seedPerson("Sam Okafor");
        yield* db.agentMemoryEntityAlias.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            scopeKey: WORKSPACE_SCOPE_KEY,
            memoryId: BRUNO_MEMORY_ID,
            alias: "Priya",
            aliasNormalized: "priya",
            canonicalName: "Priya Natarajan",
            canonicalNormalized: "priya natarajan",
            source: "extraction",
          },
        });

        const linked = yield* linkMemberEntities({ organizationId: REINTERSECT_ORG_ID });

        expect(linked.linked).toBe(1);
        expect(linked.memoryIds).toStrictEqual([BRUNO_MEMORY_ID]);
        expect((yield* personRow("Priya Natarajan")).memberId).toBe("member-priya");
        expect((yield* personRow("Sam Okafor")).memberId).toBeNull();

        const alias = yield* db.agentMemoryEntityAlias.findFirstOrThrow({
          where: { organizationId: REINTERSECT_ORG_ID, aliasNormalized: "priya" },
          select: { memberId: true },
        });

        expect(alias.memberId).toBe("member-priya");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
