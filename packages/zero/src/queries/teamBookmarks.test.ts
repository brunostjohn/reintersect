import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, FABIA_TEAM_ID, PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runZQL } from "#__test__/index";
import { teamBookmarkQueries } from "#queries/teamBookmarks";

const forCircle = (teamId: string, ctx = BRUNO_CTX) =>
  runZQL(teamBookmarkQueries.forCircle.fn({ args: { teamId }, ctx }));

describe("teamBookmarks.forCircle", () => {
  it.effect(
    "returns the circle's bookmarks to its members ordered by position",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* db.teamBookmark.create({
          data: {
            id,
            teamId: ALL_HANDS_TEAM_ID,
            kind: "link",
            name: "First",
            href: "https://example.com",
            position: "0",
          },
        });

        const rows = yield* forCircle(ALL_HANDS_TEAM_ID, FABIA_CTX);
        const positions = rows.map(({ position }) => position);

        expect(rows[0]?.id).toBe(id);
        expect(rows.every(({ teamId }) => teamId === ALL_HANDS_TEAM_ID)).toBe(true);
        expect(positions).toStrictEqual([...positions].sort());
        expect(rows.some(({ kind, parentId }) => kind === "link" && parentId !== null)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing to people outside the circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamBookmark.create({
          data: {
            id: createId(),
            teamId: FABIA_TEAM_ID,
            kind: "link",
            name: "Private",
            href: "https://example.com",
            position: "a0",
          },
        });

        expect(yield* forCircle(FABIA_TEAM_ID, BRUNO_CTX)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
