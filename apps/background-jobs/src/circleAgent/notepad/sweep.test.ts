import { describe, expect, it } from "@effect/vitest";
import { FRENS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Order, TestClock } from "effect";
import { sweepCircleAgentNotes } from "./sweep";

const NOW = Date.parse("2026-10-22T12:00:00.000Z");

const fromNow = (offset: Duration.DurationInput) => new Date(NOW + Duration.toMillis(offset));

const ago = (offset: Duration.DurationInput) => new Date(NOW - Duration.toMillis(offset));

const note = (id: string) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  audience: "circle" as const,
  teamId: FRENS_TEAM_ID,
  kind: "fact" as const,
  text: `Note ${id}`,
  authorKind: "agent" as const,
});

describe("sweepCircleAgentNotes", () => {
  it.effect(
    "deletes expired active notes and done notes past their retention",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const notes = [
          { ...note("expired"), expiresAt: ago("1 minute") },
          { ...note("expiring-later"), expiresAt: fromNow("1 day") },
          { ...note("open-ended") },
          { ...note("done-long-ago"), status: "done" as const, doneAt: ago("15 days") },
          { ...note("done-recently"), status: "done" as const, doneAt: ago("13 days") },
          {
            ...note("done-with-past-expiry"),
            status: "done" as const,
            doneAt: ago("1 day"),
            expiresAt: ago("1 hour"),
          },
        ];

        yield* db.circleAgentNote.createMany({ data: notes });
        yield* TestClock.setTime(NOW);
        yield* sweepCircleAgentNotes;

        const remaining = yield* db.circleAgentNote.findMany({
          where: { id: { in: Array.map(notes, ({ id }) => id) } },
          select: { id: true },
        });

        expect(
          Array.sort(
            Array.map(remaining, ({ id }) => id),
            Order.string,
          ),
        ).toStrictEqual(["done-recently", "done-with-past-expiry", "expiring-later", "open-ended"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
