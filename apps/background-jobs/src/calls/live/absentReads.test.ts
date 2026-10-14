import type { FindPeopleForTopicOptions } from "@reintersect/agent-memory";
import type { LiveMemoryReach } from "./memoryReach";
import type { ListenerCall } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, scopeKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { absentReadsLive } from "./absentReads";

const CALL: ListenerCall = {
  callId: "call_absent_reads",
  roomName: "call_absent_reads",
  organizationId: REINTERSECT_ORG_ID,
  teamId: ALL_HANDS_TEAM_ID,
  postId: "post_absent_reads",
  teamSlug: "all-hands",
  createdByMemberId: BRUNO_MEMBER_ID,
  createdByUserId: BRUNO_USER_ID,
};

const WORKSPACE_SCOPE_KEY = scopeKey({ kind: "workspace", organizationId: REINTERSECT_ORG_ID });

const OPEN_REACH: LiveMemoryReach = { connected: false, publicScopes: [] };

const DESIGN_SCOPE = {
  kind: "circle" as const,
  organizationId: REINTERSECT_ORG_ID,
  teamId: "absent-reads-design-public",
};

const peopleSearches: FindPeopleForTopicOptions[] = [];

const TestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.succeed(AgentMemory, {
    entities: {
      findPeople: (options: FindPeopleForTopicOptions) =>
        Effect.sync(() => {
          peopleSearches.push(options);

          return [];
        }),
    },
  } as unknown as AgentMemory),
);

interface SeedCommitmentOptions {
  readonly id: string;
  readonly memberId: string;
  readonly entity: string;
  readonly createdAt: Date;
}

const seedCommitment = Effect.fn("test.seedCommitment")(function* ({
  id,
  memberId,
  entity,
  createdAt,
}: SeedCommitmentOptions) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "workspace",
      scopeKey: WORKSPACE_SCOPE_KEY,
      kind: "commitment",
      text: `Promised to look at ${entity}.`,
      contentHash: id,
      aboutMemberId: memberId,
      createdAt,
      entities: {
        create: {
          organizationId: REINTERSECT_ORG_ID,
          scopeKey: WORKSPACE_SCOPE_KEY,
          name: entity,
          normalizedName: entity,
          type: "other",
        },
      },
    },
  });
});

describe("absentReadsLive", () => {
  it.effect(
    "reads each absent member's own memories so a busy member leaves room for the rest",
    () =>
      Effect.gen(function* () {
        const reads = yield* absentReadsLive;

        yield* Effect.forEach(
          Array.range(1, 25),
          (index) =>
            seedCommitment({
              id: `absent_reads_bruno_${index}`,
              memberId: BRUNO_MEMBER_ID,
              entity: `bruno topic ${index}`,
              createdAt: new Date(Date.UTC(2026, 8, 20, 10, index)),
            }),
          { discard: true },
        );
        yield* seedCommitment({
          id: "absent_reads_fabia",
          memberId: FABIA_MEMBER_ID,
          entity: "invoices",
          createdAt: new Date(Date.UTC(2026, 8, 1)),
        });

        const topics = yield* reads.topicsFor({
          call: CALL,
          memberIds: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID],
          reach: OPEN_REACH,
          text: "The invoices are late again.",
        });

        expect(topics.find(({ memberId }) => memberId === FABIA_MEMBER_ID)?.entities).toEqual([
          "invoices",
        ]);
        expect(topics.find(({ memberId }) => memberId === BRUNO_MEMBER_ID)?.entities).toHaveLength(
          10,
        );
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "names an absent member by the first word of their name when they have no first name",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const reads = yield* absentReadsLive;

        yield* db.user.update({
          where: { id: FABIA_USER_ID },
          data: { firstName: " ", name: "Fabia Longsurname" },
        });

        const circle = yield* reads.circleMembers({
          organizationId: REINTERSECT_ORG_ID,
          teamId: ALL_HANDS_TEAM_ID,
          seated: [],
        });

        expect(circle.find(({ memberId }) => memberId === FABIA_MEMBER_ID)?.firstName).toBe(
          "Fabia",
        );
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never reads a note left for a member in a call as that member's own work",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const reads = yield* absentReadsLive;
        const circleScopeKey = scopeKey({
          kind: "circle",
          organizationId: REINTERSECT_ORG_ID,
          teamId: ALL_HANDS_TEAM_ID,
        });
        const workState = (id: string, entity: string, createdAt: Date, tag: string | null) =>
          db.agentMemory.create({
            data: {
              id,
              organizationId: REINTERSECT_ORG_ID,
              scopeKind: "circle",
              scopeKey: circleScopeKey,
              teamId: ALL_HANDS_TEAM_ID,
              kind: "work_state",
              text: `Working on ${entity}.`,
              contentHash: id,
              aboutMemberId: FABIA_MEMBER_ID,
              tag,
              createdAt,
              entities: {
                create: {
                  organizationId: REINTERSECT_ORG_ID,
                  scopeKey: circleScopeKey,
                  name: entity,
                  normalizedName: entity,
                  type: "other",
                },
              },
            },
          });

        yield* workState("absent_reads_fabia_work", "invoices", new Date(), null);
        yield* workState(
          "absent_reads_fabia_note",
          "pricing",
          new Date(Date.now() + 60_000),
          "call_note",
        );

        const topics = yield* reads.topicsFor({
          call: CALL,
          memberIds: [FABIA_MEMBER_ID],
          reach: OPEN_REACH,
          text: "The pricing page is late.",
        });

        expect(topics[0]?.entities).toEqual(["invoices"]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads the circle, the workspace and the workspace's public circles in an unconnected circle",
    () =>
      Effect.gen(function* () {
        const reads = yield* absentReadsLive;

        peopleSearches.length = 0;
        yield* reads.topicsFor({
          call: CALL,
          memberIds: [FABIA_MEMBER_ID],
          reach: { connected: false, publicScopes: [DESIGN_SCOPE] },
          text: "The invoices are late again.",
        });

        expect(peopleSearches.map(({ scopes }) => scopes)).toEqual([
          [
            { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID },
            { kind: "workspace", organizationId: REINTERSECT_ORG_ID },
            DESIGN_SCOPE,
          ],
        ]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads only the circle's memory in a connected circle",
    () =>
      Effect.gen(function* () {
        const reads = yield* absentReadsLive;

        peopleSearches.length = 0;
        yield* seedCommitment({
          id: "absent_reads_fabia_workspace",
          memberId: FABIA_MEMBER_ID,
          entity: "invoices",
          createdAt: new Date(Date.UTC(2026, 8, 1)),
        });

        const topics = yield* reads.topicsFor({
          call: CALL,
          memberIds: [FABIA_MEMBER_ID],
          reach: { connected: true, publicScopes: [] },
          text: "The invoices are late again.",
        });

        expect(topics[0]?.entities).toEqual([]);
        expect(peopleSearches.map(({ scopes }) => scopes)).toEqual([
          [{ kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID }],
        ]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );
});
