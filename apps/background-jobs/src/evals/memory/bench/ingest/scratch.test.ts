import type { MemoryBenchmarkCase } from "#evals/memory/bench/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import {
  memoryBenchScopes,
  memoryBenchSubjects,
  memoryBenchTurnKey,
  prepareMemoryBenchCase,
} from "#evals/memory/bench/ingest/scratch";

const SESSION_DATE = new Date("2026-05-01T09:00:00.000Z");

const benchCase: MemoryBenchmarkCase = {
  benchmark: "locomo",
  caseId: "conv-26",
  baseCaseId: null,
  addedSessionIds: [],
  circles: [],
  people: [
    { handle: "m1", name: "Caroline", role: "person" },
    { handle: "m2", name: "Melanie", role: "person" },
    { handle: "a1", name: "Assistant", role: "agent" },
  ],
  sessions: [
    {
      id: "session-1",
      date: SESSION_DATE,
      turns: [
        { id: "D1:1", speaker: "m1", text: "I adopted a greyhound called Pixel." },
        { id: "D1:2", speaker: "a1", text: "Congratulations on Pixel." },
        { id: "D1:3", speaker: "m2", text: "Pixel already rules the sofa." },
      ],
    },
  ],
  questions: [],
};

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: false }), MeilisearchTestLayer);

describe("prepareMemoryBenchCase", () => {
  it.effect(
    "creates a team per circle, makes every person a member of it, and retrieves in its scope",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const scratch = yield* prepareMemoryBenchCase({
          benchCase: { ...benchCase, circles: [{ handle: "c1", name: "Design" }] },
        });
        const teamId = scratch.teamIdByHandle.get("c1") ?? "";

        expect(teamId).not.toBe("");

        const team = yield* db.team.findUniqueOrThrow({
          where: { id: teamId },
          select: { name: true, orgId: true, teamMembers: { select: { memberId: true } } },
        });

        expect(team.name).toBe("Design");
        expect(team.orgId).toBe(scratch.organizationId);
        expect(team.teamMembers.map(({ memberId }) => memberId).sort()).toStrictEqual(
          [...scratch.memberIdByHandle.values()].sort(),
        );
        expect(memoryBenchScopes(scratch)).toContainEqual({
          kind: "circle",
          organizationId: scratch.organizationId,
          teamId,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "creates one member per person, one conversation per session and one message per person turn",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const scratch = yield* prepareMemoryBenchCase({ benchCase });

        expect(scratch.memberIdByHandle.size).toBe(2);
        expect(scratch.memberIdByHandle.has("a1")).toBe(false);
        expect(scratch.subject.memberId).toBe(scratch.memberIdByHandle.get("m1"));
        expect([...scratch.sessionConversationIds.keys()]).toStrictEqual(["session-1"]);
        expect([...scratch.turnMessageIds.keys()]).toStrictEqual([
          memoryBenchTurnKey("session-1", "D1:1"),
          memoryBenchTurnKey("session-1", "D1:3"),
        ]);

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: scratch.sessionConversationIds.get("session-1") ?? "" },
          select: {
            hasMultipleParticipants: true,
            memberId: true,
            organizationId: true,
            purpose: true,
            title: true,
            userMessages: { select: { authorId: true, createdAt: true, id: true } },
          },
        });

        expect(conversation.organizationId).toBe(scratch.organizationId);
        expect(conversation.memberId).toBe(scratch.subject.memberId);
        expect(conversation.purpose).toBe("chat");
        expect(conversation.title).toBe("session-1");
        expect(conversation.hasMultipleParticipants).toBe(true);
        expect(conversation.userMessages).toHaveLength(2);
        expect(
          conversation.userMessages.map(
            ({ createdAt }) => createdAt.getTime() - SESSION_DATE.getTime(),
          ),
        ).toStrictEqual([0, 2000]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "returns the same ids when the case is prepared twice",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const first = yield* prepareMemoryBenchCase({ benchCase });
        const second = yield* prepareMemoryBenchCase({ benchCase });

        expect(second).toStrictEqual(first);
        expect(yield* db.member.count({ where: { organizationId: first.organizationId } })).toBe(2);
        expect(
          yield* db.memberAgentConversationUserMessage.count({
            where: { conversation: { organizationId: first.organizationId } },
          }),
        ).toBe(2);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "scopes every member plus the workspace and subjects every person",
    () =>
      Effect.gen(function* () {
        const scratch = yield* prepareMemoryBenchCase({ benchCase });

        expect(memoryBenchScopes(scratch).map((scope) => scope.kind)).toStrictEqual([
          "member",
          "member",
          "workspace",
        ]);
        expect(
          memoryBenchSubjects(benchCase, scratch).map(({ memberId }) => memberId),
        ).toStrictEqual([...scratch.memberIdByHandle.values()]);
        expect(memoryBenchSubjects(benchCase, scratch).map(({ userId }) => userId)).toStrictEqual([
          ...scratch.userIdByHandle.values(),
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
