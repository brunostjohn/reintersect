import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import { findLastCall, LAST_CALL_SELECT, lastCallTimeZone } from "#calls/lastCall";

const ENDED_AT = new Date("2026-09-03T15:00:00.000Z");
const STARTED_AT = new Date("2026-09-24T10:00:00.000Z");

const ROW = {
  id: "call_previous",
  title: "Kickoff",
  endedAt: ENDED_AT,
  summary: { headline: "Billing moves in October" },
  timeZone: null,
  transcriptVersion: 0,
  summaryTranscriptVersion: 0,
  createdBy: { timeZone: "Europe/Dublin" },
};

const prismaReturning = (row: unknown, asked: Array<unknown>) =>
  Layer.succeed(PrismaService, {
    call: {
      findFirst: (args: unknown) =>
        Effect.sync(() => {
          asked.push(args);

          return row;
        }),
    },
  } as never);

const CIRCLE_ANCHOR = { id: "call_now", postId: "post_1", dmMemberAId: null, dmMemberBId: null };

describe("findLastCall", () => {
  it.effect("finds the newest summarized call of the conversation that ended before this one", () =>
    Effect.gen(function* () {
      const asked: Array<unknown> = [];
      const found = yield* findLastCall({ ...CIRCLE_ANCHOR, startedAt: STARTED_AT }).pipe(
        Effect.provide(prismaReturning(ROW, asked)),
      );

      expect(found).toStrictEqual(Option.some(ROW));
      expect(asked).toStrictEqual([
        {
          where: {
            postId: "post_1",
            id: { not: "call_now" },
            status: "ended",
            processingStatus: "ready",
            summaryAt: { not: null },
            endedAt: { lte: STARTED_AT },
          },
          orderBy: [{ endedAt: "desc" }, { id: "desc" }],
          select: LAST_CALL_SELECT,
        },
      ]);
    }),
  );

  it.effect("accepts any ended call while this one has not started", () =>
    Effect.gen(function* () {
      const asked: Array<{ readonly where: { readonly endedAt: unknown } }> = [];

      yield* findLastCall({ ...CIRCLE_ANCHOR, startedAt: null }).pipe(
        Effect.provide(prismaReturning(ROW, asked)),
      );

      expect(asked[0]?.where.endedAt).toStrictEqual({ not: null });
    }),
  );

  it.effect("finds nothing without a previous call or without an end time", () =>
    Effect.gen(function* () {
      const anchor = { ...CIRCLE_ANCHOR, startedAt: STARTED_AT };
      const missing = yield* findLastCall(anchor).pipe(Effect.provide(prismaReturning(null, [])));
      const unended = yield* findLastCall(anchor).pipe(
        Effect.provide(prismaReturning({ ...ROW, endedAt: null }, [])),
      );

      expect(missing).toStrictEqual(Option.none());
      expect(unended).toStrictEqual(Option.none());
    }),
  );
  it.effect("looks back within the same pair for a DM call", () =>
    Effect.gen(function* () {
      const asked: Array<{ readonly where: Record<string, unknown> }> = [];

      yield* findLastCall({
        id: "call_now",
        postId: null,
        dmMemberAId: "member_a",
        dmMemberBId: "member_b",
        startedAt: STARTED_AT,
      }).pipe(Effect.provide(prismaReturning(ROW, asked)));

      expect(asked[0]?.where).toMatchObject({ dmMemberAId: "member_a", dmMemberBId: "member_b" });
      expect(asked[0]?.where).not.toHaveProperty("postId");
    }),
  );
});

describe("lastCallTimeZone", () => {
  it("prefers the call's own zone, then its creator's", () => {
    expect(lastCallTimeZone({ timeZone: "America/New_York", createdBy: { timeZone: null } })).toBe(
      "America/New_York",
    );
    expect(lastCallTimeZone({ timeZone: null, createdBy: { timeZone: "Europe/Dublin" } })).toBe(
      "Europe/Dublin",
    );
    expect(lastCallTimeZone({ timeZone: null, createdBy: { timeZone: null } })).toBeUndefined();
  });
});
