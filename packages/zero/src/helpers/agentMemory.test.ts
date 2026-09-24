import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_CIRCLE_MEMORY_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_WORKSPACE_MEMORY_ID,
  SANDBOX_ORG_ID,
  SUPERSEDING_MEMORY_ID,
} from "@reintersect/database";
import { Array, Effect, Order, pipe } from "effect";
import { AUSTIN_CTX, BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runZQL } from "#__test__/index";
import { builder } from "#builder";
import { currentMemory, readableMemory, uniqueMemoryTexts } from "#helpers/index";

const MEMBER_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;
const RETIRED_AT = new Date("2026-02-01T12:00:00.000Z");

const sortedIds = (rows: ReadonlyArray<{ readonly id: string }>) =>
  pipe(
    rows,
    Array.map(({ id }) => id),
    Array.sort(Order.string),
  );

const currentMemberMemoryIds = runZQL(
  currentMemory(builder.agentMemory.where("scopeKey", "=", MEMBER_SCOPE_KEY)),
).pipe(Effect.map(sortedIds));

const readableIds = (ctx: typeof BRUNO_CTX) =>
  runZQL(readableMemory(ctx)(builder.agentMemory)).pipe(Effect.map(sortedIds));

describe("currentMemory", () => {
  it.effect(
    "excludes superseded, forgotten and retired memories",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        expect(yield* currentMemberMemoryIds).toEqual([BRUNO_MEMORY_ID, SUPERSEDING_MEMORY_ID]);

        yield* db.agentMemory.update({
          where: { id: SUPERSEDING_MEMORY_ID },
          data: { retiredAt: RETIRED_AT },
        });

        expect(yield* currentMemberMemoryIds).toEqual([BRUNO_MEMORY_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("readableMemory", () => {
  it.effect(
    "serves a member-scope memory to its owner and nobody else",
    () =>
      Effect.gen(function* () {
        expect(yield* readableIds(BRUNO_CTX)).toContain(BRUNO_MEMORY_ID);

        expect(yield* readableIds(AUSTIN_CTX)).toEqual([
          ALL_HANDS_CIRCLE_MEMORY_ID,
          REINTERSECT_WORKSPACE_MEMORY_ID,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves a circle memory to circle members and stops when the membership is disabled",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        expect(yield* readableIds(FABIA_CTX)).toContain(ALL_HANDS_CIRCLE_MEMORY_ID);

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { disabled: true },
        });

        expect(yield* readableIds(FABIA_CTX)).not.toContain(ALL_HANDS_CIRCLE_MEMORY_ID);
        expect(yield* readableIds(BRUNO_CTX)).toContain(ALL_HANDS_CIRCLE_MEMORY_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves a workspace memory to every member and none from another workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        expect(yield* readableIds(BRUNO_CTX)).toContain(REINTERSECT_WORKSPACE_MEMORY_ID);
        expect(yield* readableIds(FABIA_CTX)).toContain(REINTERSECT_WORKSPACE_MEMORY_ID);
        expect(yield* readableIds(AUSTIN_CTX)).toContain(REINTERSECT_WORKSPACE_MEMORY_ID);

        yield* db.agentMemory.update({
          where: { id: REINTERSECT_WORKSPACE_MEMORY_ID },
          data: { organizationId: SANDBOX_ORG_ID, scopeKey: `workspace:${SANDBOX_ORG_ID}` },
        });

        expect(yield* readableIds(BRUNO_CTX)).not.toContain(REINTERSECT_WORKSPACE_MEMORY_ID);
        expect(yield* readableIds(FABIA_CTX)).not.toContain(REINTERSECT_WORKSPACE_MEMORY_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("uniqueMemoryTexts", () => {
  it("keeps the first row per normalised text", () => {
    const rows = [
      { id: "first", text: "Ships  the\nrelease on Friday" },
      { id: "twin", text: "  ships the release on friday " },
      { id: "other", text: "Prefers async updates" },
    ];

    expect(uniqueMemoryTexts(rows)).toStrictEqual([rows[0], rows[2]]);
  });
});
