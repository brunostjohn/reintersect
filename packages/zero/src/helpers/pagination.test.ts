import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { asQueryInternals } from "@reintersect/database/zero/internals";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { builder } from "#builder";
import {
  interpolateTimeStartRow,
  interpolateUlidStartRow,
  PAGINATE_OPTIONAL_DEFAULT_LIMIT,
  paginateOptional,
} from "#helpers/pagination";
import { eventQueries } from "#queries/events";

const brunoCtx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const queryPage = (limit: number, start: { id: string; sortPath: string } | null) =>
  runZQL(
    eventQueries.conversationEvents.fn({
      args: {
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        teamId: ALL_HANDS_TEAM_ID,
        limit,
        dir: "forward",
        start,
      },
      ctx: brunoCtx,
    }),
  );

describe("paginate start cursor", () => {
  it.effect("resumes a sortPath-ordered page exclusively after the anchor row", () =>
    Effect.gen(function* () {
      const firstPage = yield* queryPage(5, null);
      expect(firstPage).toHaveLength(5);

      const [, , , , anchor] = firstPage;
      const secondPage = yield* queryPage(5, { id: anchor.id, sortPath: anchor.sortPath });

      expect(secondPage).toHaveLength(5);
      expect(secondPage.map(({ id }) => id)).not.toContain(anchor.id);
      for (const row of secondPage) {
        expect(row.sortPath > anchor.sortPath).toBe(true);
      }

      const contiguous = yield* queryPage(10, null);
      expect([...firstPage, ...secondPage].map(({ id }) => id)).toEqual(
        contiguous.map(({ id }) => id),
      );
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
  it.effect("includes the destination row when navigation supplies its cursor", () =>
    Effect.gen(function* () {
      const firstPage = yield* queryPage(5, null);
      const [, , , , anchor] = firstPage;
      const page = yield* runZQL(
        eventQueries.conversationEvents.fn({
          args: {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            teamId: ALL_HANDS_TEAM_ID,
            limit: 5,
            dir: "forward",
            start: { id: anchor.id, sortPath: anchor.sortPath },
            inclusive: true,
          },
          ctx: brunoCtx,
        }),
      );
      expect(page).toHaveLength(5);
      expect(page[0].id).toBe(anchor.id);
      expect(page[0].reply).toBeDefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("paginateOptional", () => {
  const astOf = (args: Parameters<typeof paginateOptional>[1]) =>
    asQueryInternals(paginateOptional(builder.teamMessageBoardEvent, args)).ast;

  it("bounds a page whose caller omits the limit and direction, newest first", () => {
    const ast = astOf({ orderBy: "sortPath" });

    expect(ast.limit).toBe(PAGINATE_OPTIONAL_DEFAULT_LIMIT);
    expect(ast.orderBy).toStrictEqual([["sortPath", "desc"]]);
  });

  it("keeps the caller's limit, direction and cursor when they are given", () => {
    const ast = astOf({
      limit: 5,
      dir: "forward",
      start: { id: "event-1", sortPath: "path-1" },
      orderBy: "sortPath",
    });

    expect(ast.limit).toBe(5);
    expect(ast.orderBy).toStrictEqual([["sortPath", "asc"]]);
    expect(ast.start).toStrictEqual({
      row: { id: "event-1", sortPath: "path-1" },
      exclusive: true,
    });
  });
});

describe("interpolateTimeStartRow", () => {
  const DAY_MS = 86_400_000;
  const NEWEST = 1_750_000_000_000;
  const OLDEST = NEWEST - 100 * DAY_MS;

  it("interpolates a descending list with a high id tiebreak", () => {
    const cursor = interpolateTimeStartRow({
      index: 500,
      count: 1000,
      firstRowMs: NEWEST,
      lastRowMs: OLDEST,
    });

    expect(cursor).toEqual({ id: "\uffff", createdAt: NEWEST - 50 * DAY_MS });
  });

  it("interpolates an ascending list with a low id tiebreak", () => {
    const cursor = interpolateTimeStartRow({
      index: 250,
      count: 1000,
      firstRowMs: OLDEST,
      lastRowMs: NEWEST,
    });

    expect(cursor).toEqual({ id: "\u0000", createdAt: OLDEST + 25 * DAY_MS });
  });

  it("clamps past-the-end indices and rounds fractional bounds", () => {
    const fractionalOldest = OLDEST + 0.4321;
    const cursor = interpolateTimeStartRow({
      index: 5000,
      count: 1000,
      firstRowMs: NEWEST,
      lastRowMs: fractionalOldest,
    });

    expect(cursor?.createdAt).toBe(Math.round(fractionalOldest));
  });

  it("declines for empty lists, non-positive indices, and non-finite bounds", () => {
    expect(
      interpolateTimeStartRow({ index: 10, count: 0, firstRowMs: NEWEST, lastRowMs: OLDEST }),
    ).toBeNull();
    expect(
      interpolateTimeStartRow({ index: 0, count: 100, firstRowMs: NEWEST, lastRowMs: OLDEST }),
    ).toBeNull();
    expect(
      interpolateTimeStartRow({
        index: 10,
        count: 100,
        firstRowMs: NEWEST,
        lastRowMs: Number.POSITIVE_INFINITY,
      }),
    ).toBeNull();
  });
});

describe("interpolateUlidStartRow", () => {
  const DAY_MS = 86_400_000;
  const NEWEST = 1_750_000_000_000;
  const OLDEST = NEWEST - 100 * DAY_MS;

  it("interpolates a descending list toward older timestamps with an inclusive upper tail", () => {
    const cursor = interpolateUlidStartRow({
      index: 500,
      count: 1000,
      firstRowMs: NEWEST,
      lastRowMs: OLDEST,
    });

    expect(cursor).not.toBeNull();
    expect(cursor?.sortPath).toHaveLength(26);
    expect(cursor?.sortPath.endsWith("Z".repeat(16))).toBe(true);
    expect(cursor?.id).toBe(cursor?.sortPath);
    expect(decodeUlidTime(cursor?.sortPath ?? "")).toBe(NEWEST - 50 * DAY_MS);
  });

  it("interpolates an ascending list toward newer timestamps with an inclusive lower tail", () => {
    const cursor = interpolateUlidStartRow({
      index: 250,
      count: 1000,
      firstRowMs: OLDEST,
      lastRowMs: NEWEST,
    });

    expect(cursor?.sortPath.endsWith("0".repeat(16))).toBe(true);
    expect(decodeUlidTime(cursor?.sortPath ?? "")).toBe(OLDEST + 25 * DAY_MS);
  });

  it("clamps an index past the end to the far bound", () => {
    const cursor = interpolateUlidStartRow({
      index: 5000,
      count: 1000,
      firstRowMs: NEWEST,
      lastRowMs: OLDEST,
    });

    expect(decodeUlidTime(cursor?.sortPath ?? "")).toBe(OLDEST);
  });

  it("rounds fractional bounds to a valid ULID timestamp at full clamp", () => {
    const fractionalOldest = OLDEST + 0.2856;
    const cursor = interpolateUlidStartRow({
      index: 1000,
      count: 1000,
      firstRowMs: NEWEST,
      lastRowMs: fractionalOldest,
    });

    expect(cursor).not.toBeNull();
    expect(decodeUlidTime(cursor?.sortPath ?? "")).toBe(Math.round(fractionalOldest));
  });

  it("declines for empty lists and non-positive indices", () => {
    expect(
      interpolateUlidStartRow({ index: 10, count: 0, firstRowMs: NEWEST, lastRowMs: OLDEST }),
    ).toBeNull();
    expect(
      interpolateUlidStartRow({ index: 0, count: 100, firstRowMs: NEWEST, lastRowMs: OLDEST }),
    ).toBeNull();
    expect(
      interpolateUlidStartRow({
        index: 10,
        count: 100,
        firstRowMs: Number.NaN,
        lastRowMs: OLDEST,
      }),
    ).toBeNull();
  });
});
