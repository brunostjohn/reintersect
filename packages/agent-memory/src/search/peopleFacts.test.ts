import type { MemoryKind, MemorySalience, MemoryScope, MemorySubject } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { peopleFacts } from "./peopleFacts";

const BRUNO: MemorySubject = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId: ALL_HANDS_TEAM_ID,
};

const TWIN_FACT = "Bruno runs the connector mirror rollout.";

const FRENS_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId: FRENS_TEAM_ID,
};

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

interface SeedFactOptions {
  readonly aboutMemberId: string;
  readonly createdAt: string;
  readonly id: string;
  readonly kind: MemoryKind;
  readonly personal?: boolean;
  readonly salience?: MemorySalience;
  readonly teamId?: string;
  readonly text: string;
}

const seedFact = Effect.fn("peopleFacts.test.seedFact")(function* ({
  aboutMemberId,
  createdAt,
  id,
  kind,
  personal = false,
  salience = "useful",
  teamId = ALL_HANDS_TEAM_ID,
  text,
}: SeedFactOptions) {
  const db = yield* PrismaService;

  return yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      ...(personal
        ? {
            scopeKind: "member" as const,
            scopeKey: `member:${BRUNO_MEMBER_ID}`,
            memberId: BRUNO_MEMBER_ID,
          }
        : { scopeKind: "circle" as const, scopeKey: `circle:${teamId}`, teamId }),
      kind,
      text,
      salience,
      aboutMemberId,
      contentHash: id,
      createdAt: new Date(createdAt),
      updatedAt: new Date(createdAt),
    },
    select: { id: true },
  });
});

const seedSharedFacts = Effect.gen(function* () {
  yield* seedFact({
    aboutMemberId: BRUNO_MEMBER_ID,
    createdAt: "2026-09-01T09:00:00.000Z",
    id: "mem0peoplebrunoprofile01",
    kind: "profile",
    salience: "core",
    text: "Bruno owns the sync engine.",
  });
  yield* seedFact({
    aboutMemberId: BRUNO_MEMBER_ID,
    createdAt: "2026-09-10T09:00:00.000Z",
    id: "mem0peoplebrunodecide001",
    kind: "decision",
    text: "Bruno decided the deploy runs from dev.",
  });
  yield* seedFact({
    aboutMemberId: BRUNO_MEMBER_ID,
    createdAt: "2026-09-02T09:00:00.000Z",
    id: "mem0peoplebrunowork00001",
    kind: "work_state",
    text: "Bruno is migrating the queue.",
  });
  yield* seedFact({
    aboutMemberId: BRUNO_MEMBER_ID,
    createdAt: "2026-09-11T09:00:00.000Z",
    id: "mem0peoplebrunoknow00001",
    kind: "knowledge",
    text: "Bruno wrote the runbook.",
  });
  yield* seedFact({
    aboutMemberId: BRUNO_MEMBER_ID,
    createdAt: "2026-09-12T09:00:00.000Z",
    id: "mem0peoplebrunopersona01",
    kind: "personal",
    personal: true,
    salience: "core",
    text: "Bruno is moving flat this month.",
  });
});

describe("peopleFacts", () => {
  it.effect(
    "returns the two most salient shared facts per person, dropping people with nothing shared",
    () =>
      Effect.gen(function* () {
        yield* seedSharedFacts;

        const people = yield* peopleFacts({
          memberIds: [FABIA_MEMBER_ID, BRUNO_MEMBER_ID],
          scopes: [MEMBER_SCOPE, CIRCLE_SCOPE],
          subject: BRUNO,
        });

        expect(people).toHaveLength(1);
        expect(people[0]?.memberId).toBe(BRUNO_MEMBER_ID);
        expect(people[0]?.name.length).toBeGreaterThan(0);
        expect(people[0]?.facts.map(({ id }) => id)).toStrictEqual([
          "mem0peoplebrunoprofile01",
          "mem0peoplebrunoknow00001",
        ]);
        expect(people[0]?.facts.map(({ scope }) => scope.kind)).toStrictEqual(["circle", "circle"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "never reads personal facts and never reads a member scope",
    () =>
      Effect.gen(function* () {
        yield* seedSharedFacts;

        const people = yield* peopleFacts({
          memberIds: [BRUNO_MEMBER_ID],
          scopes: [MEMBER_SCOPE],
          subject: BRUNO,
        });

        expect(people).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "serves a circle knowledge fact whose subject is the person it is about",
    () =>
      Effect.gen(function* () {
        yield* seedFact({
          aboutMemberId: BRUNO_MEMBER_ID,
          createdAt: "2026-09-14T09:00:00.000Z",
          id: "mem0peoplebrunoowns00001",
          kind: "knowledge",
          salience: "core",
          text: "Bruno owns billing for the Platform circle.",
        });

        const people = yield* peopleFacts({
          memberIds: [BRUNO_MEMBER_ID],
          scopes: [CIRCLE_SCOPE],
          subject: BRUNO,
        });

        expect(people[0]?.facts.map(({ id }) => id)).toContain("mem0peoplebrunoowns00001");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "collapses the same fact mirrored into two circles the reader belongs to",
    () =>
      Effect.gen(function* () {
        yield* seedFact({
          aboutMemberId: BRUNO_MEMBER_ID,
          createdAt: "2026-09-13T09:00:00.000Z",
          id: "mem0peopletwinallhands01",
          kind: "profile",
          text: TWIN_FACT,
        });
        yield* seedFact({
          aboutMemberId: BRUNO_MEMBER_ID,
          createdAt: "2026-09-13T09:00:00.000Z",
          id: "mem0peopletwinfrens00001",
          kind: "profile",
          teamId: FRENS_TEAM_ID,
          text: TWIN_FACT,
        });

        const people = yield* peopleFacts({
          memberIds: [BRUNO_MEMBER_ID],
          scopes: [CIRCLE_SCOPE, FRENS_SCOPE],
          subject: BRUNO,
        });

        expect(people[0]?.facts.map(({ text }) => text)).toStrictEqual([TWIN_FACT]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
