import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Order } from "effect";
import { StatusChangeWhyCopiesBackfill } from "./statusChangeWhyCopies";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const BEFORE = new Date("2026-01-01T00:00:00.000Z");
const AFTER = new Date("2026-07-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };

interface SeedChange {
  readonly id: string;
  readonly teamId: string;
  readonly toPhase: "waiting" | "discussing" | "agreed";
  readonly why: string | null;
  readonly cause?: "rules" | "model" | "call_agreed";
  readonly cardTask?: "status" | "settled";
  readonly createdAt?: Date;
}

const CHANGES: ReadonlyArray<SeedChange> = [
  { id: "waiting-copy", teamId: "acme-chat", toPhase: "waiting", why: "can you send the key?" },
  {
    id: "rules-agreed-copy",
    teamId: "acme-chat",
    toPhase: "agreed",
    why: "sounds good",
    cause: "rules",
  },
  {
    id: "settled-statement",
    teamId: "acme-chat",
    toPhase: "agreed",
    why: "The team will ship on Friday",
    cause: "model",
    cardTask: "settled",
  },
  {
    id: "call-statement",
    teamId: "acme-chat",
    toPhase: "agreed",
    why: "Move the launch to Monday",
    cause: "call_agreed",
  },
  { id: "no-why", teamId: "acme-chat", toPhase: "discussing", why: null },
  {
    id: "late-copy",
    teamId: "acme-chat",
    toPhase: "waiting",
    why: "after the cutoff",
    createdAt: AFTER,
  },
  { id: "globex-copy", teamId: "globex-chat", toPhase: "waiting", why: "any update?" },
];

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.createMany({
    data: [
      { id: "acme", name: "Acme", createdAt: BEFORE },
      { id: "globex", name: "Globex", createdAt: BEFORE },
    ],
  });
  yield* db.team.createMany({
    data: Array.map(
      [
        { id: "acme-chat", orgId: "acme" },
        { id: "acme-quiet", orgId: "acme" },
        { id: "globex-chat", orgId: "globex" },
      ],
      ({ id, orgId }) => ({
        id,
        orgId,
        kind: "chat" as const,
        name: id,
        slug: id,
        emoji: "💬",
        createdAt: BEFORE,
      }),
    ),
  });
  yield* db.conversationStatusChange.createMany({
    data: Array.map(CHANGES, ({ createdAt = BEFORE, cause, cardTask, ...change }) => ({
      ...change,
      cause: cause ?? null,
      cardTask: cardTask ?? null,
      source: "machine" as const,
      evidenceAt: createdAt,
      createdAt,
    })),
  });
});

const BY_ID = Order.mapInput(Order.string, ({ id }: { readonly id: string }) => id);

const readWhys = Effect.flatMap(PrismaService, (db) =>
  db.conversationStatusChange
    .findMany({ select: { id: true, why: true } })
    .pipe(Effect.map((rows) => Array.sort(rows, BY_ID))),
);

const processRequest = (
  teamId: string,
  scope: BackfillScope = EVERYWHERE,
): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "circle", id: teamId, workspaceIds: [], attributes: {} },
  checkpoint: null,
  itemId: createId(),
  runId: createId(),
});

const discover = (scope: BackfillScope) =>
  StatusChangeWhyCopiesBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });

const testLayer = () => createAllDbsLayer({ seed: false });

describe("StatusChangeWhyCopiesBackfill", () => {
  it.effect(
    "discovers circles with a status change why, inside the scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const everywhere = yield* discover(EVERYWHERE);
        const globex = yield* discover({ kind: "workspaces", workspaceIds: ["globex"] });

        expect(Array.map(everywhere.items, ({ id }) => id)).toEqual(["acme-chat", "globex-chat"]);
        expect(everywhere.nextCursor).toBeNull();
        expect(globex.items).toEqual([
          { kind: "circle", id: "globex-chat", workspaceIds: ["globex"], attributes: {} },
        ]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "clears copied message text before the cutoff and keeps written Agreed statements, once",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* StatusChangeWhyCopiesBackfill.process(processRequest("acme-chat"));
        const rerun = yield* StatusChangeWhyCopiesBackfill.process(processRequest("acme-chat"));

        expect(result).toEqual({ status: "succeeded", metrics: { cleared: 2, kept: 2 } });
        expect(rerun).toEqual({ status: "skipped", reason: "nothing_copied" });
        expect(yield* readWhys).toEqual([
          { id: "call-statement", why: "Move the launch to Monday" },
          { id: "globex-copy", why: "any update?" },
          { id: "late-copy", why: "after the cutoff" },
          { id: "no-why", why: null },
          { id: "rules-agreed-copy", why: null },
          { id: "settled-statement", why: "The team will ship on Friday" },
          { id: "waiting-copy", why: null },
        ]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a circle outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* StatusChangeWhyCopiesBackfill.process(
          processRequest("acme-chat", { kind: "workspaces", workspaceIds: ["globex"] }),
        );

        expect(result).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(yield* readWhys).toContainEqual({
          id: "waiting-copy",
          why: "can you send the key?",
        });
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
