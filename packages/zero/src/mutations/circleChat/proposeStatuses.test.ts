import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { Effect, Exit } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import { circleChatSystemMutators } from "#mutations/index";

const REQUEST_KEY = "team-2026-10-12";

const proposal = (label: string, position: number) => ({
  id: createId(),
  phase: "doing" as const,
  label,
  examplePostIds: ["post-1", "post-2", "post-3"],
  position,
});

describe("[zero.system] circleChat.proposeStatuses", () => {
  it.effect(
    "inserts new proposals and skips labels the circle already has, ignoring case",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.circleStatus.createMany({
          data: [
            { teamId: ALL_HANDS_TEAM_ID, phase: "doing", label: "In review", state: "active" },
            { teamId: ALL_HANDS_TEAM_ID, phase: "doing", label: "Parked", state: "dismissed" },
            { teamId: ALL_HANDS_TEAM_ID, phase: "doing", label: "Blocked", state: "removed" },
          ],
        });

        const fresh = proposal("Needs design", 3);
        const blocked = proposal("Blocked", 4);

        yield* runMutator(circleChatSystemMutators.proposeStatuses, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: REQUEST_KEY,
            proposals: [fresh, proposal("in REVIEW", 5), blocked],
          },
          ctx: BRUNO_CTX,
        });
        const proposed = yield* db.circleStatus.findMany({
          where: { teamId: ALL_HANDS_TEAM_ID, state: "proposed" },
          orderBy: { position: "asc" },
          select: {
            id: true,
            label: true,
            proposedLabel: true,
            requestKey: true,
            phase: true,
            examplePostIds: true,
            position: true,
          },
        });

        expect(proposed).toEqual([
          {
            id: fresh.id,
            label: "Needs design",
            proposedLabel: "Needs design",
            requestKey: REQUEST_KEY,
            phase: "doing",
            examplePostIds: fresh.examplePostIds,
            position: 3,
          },
          {
            id: blocked.id,
            label: "Blocked",
            proposedLabel: "Blocked",
            requestKey: REQUEST_KEY,
            phase: "doing",
            examplePostIds: blocked.examplePostIds,
            position: 4,
          },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps one of two proposals that share a label",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const first = proposal("Needs design", 0);

        yield* runMutator(circleChatSystemMutators.proposeStatuses, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: REQUEST_KEY,
            proposals: [first, proposal("needs design", 1)],
          },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.circleStatus.findMany({
            where: { teamId: ALL_HANDS_TEAM_ID },
            select: { id: true },
          }),
        ).toEqual([{ id: first.id }]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses more than three proposals, long labels and fewer than three examples",
    Effect.fn(
      function* () {
        const tooMany = yield* runMutator(circleChatSystemMutators.proposeStatuses, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: REQUEST_KEY,
            proposals: ["A", "B", "C", "D"].map((label, position) => proposal(label, position)),
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const tooLong = yield* runMutator(circleChatSystemMutators.proposeStatuses, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: REQUEST_KEY,
            proposals: [proposal("Waiting for the legal team", 0)],
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const tooFew = yield* runMutator(circleChatSystemMutators.proposeStatuses, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: REQUEST_KEY,
            proposals: [{ ...proposal("Needs design", 0), examplePostIds: ["post-1", "post-2"] }],
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(tooMany)).toBe(true);
        expect(Exit.isFailure(tooLong)).toBe(true);
        expect(Exit.isFailure(tooFew)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
