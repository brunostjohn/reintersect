import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Order } from "effect";
import { QuietSweepRestoreBackfill } from "./quietSweepRestore";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const SET_AT = new Date("2026-01-01T00:00:00.000Z");
const SWEPT_AT = new Date("2026-01-08T00:00:00.000Z");
const WOKEN_AT = new Date("2026-01-09T00:00:00.000Z");
const RESWEPT_AT = new Date("2026-01-15T00:00:00.000Z");
const AFTER = new Date("2026-07-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };
const CIRCLE = "restore-chat";
const EMPTY_DOCUMENT = { type: "doc", content: [] };

type Phase = "discussing" | "done" | "decided" | "quiet";

interface SeedChange {
  readonly id: string;
  readonly fromPhase: Phase | null;
  readonly toPhase: Phase;
  readonly cause: "person" | "rules" | "quiet_sweep";
  readonly createdAt: Date;
}

interface SeedConversation {
  readonly id: string;
  readonly phase: Phase;
  readonly decided?: boolean;
  readonly changes: ReadonlyArray<SeedChange>;
}

const setDone = (postId: string): SeedChange => ({
  id: `${postId}-set`,
  fromPhase: "discussing",
  toPhase: "done",
  cause: "person",
  createdAt: SET_AT,
});

const sweptFrom = (postId: string, fromPhase: Phase, createdAt = SWEPT_AT): SeedChange => ({
  id: `${postId}-sweep`,
  fromPhase,
  toPhase: "quiet",
  cause: "quiet_sweep",
  createdAt,
});

const CONVERSATIONS: ReadonlyArray<SeedConversation> = [
  { id: "done", phase: "quiet", changes: [setDone("done"), sweptFrom("done", "done")] },
  {
    id: "decided",
    phase: "quiet",
    decided: true,
    changes: [
      { ...setDone("decided"), toPhase: "decided", cause: "rules" },
      sweptFrom("decided", "decided"),
    ],
  },
  {
    id: "decision-gone",
    phase: "quiet",
    changes: [
      { ...setDone("decision-gone"), toPhase: "decided", cause: "rules" },
      sweptFrom("decision-gone", "decided"),
    ],
  },
  {
    id: "woken",
    phase: "quiet",
    changes: [
      setDone("woken"),
      sweptFrom("woken", "done"),
      {
        id: "woken-wake",
        fromPhase: "quiet",
        toPhase: "discussing",
        cause: "rules",
        createdAt: WOKEN_AT,
      },
      { ...sweptFrom("woken", "discussing", RESWEPT_AT), id: "woken-resweep" },
    ],
  },
  {
    id: "idle-discussing",
    phase: "quiet",
    changes: [sweptFrom("idle-discussing", "discussing")],
  },
  {
    id: "late",
    phase: "quiet",
    changes: [setDone("late"), sweptFrom("late", "done", AFTER)],
  },
];

const latestChangeAt = ({ changes }: SeedConversation) =>
  Array.reduce(changes, SET_AT, (latest, { createdAt }) =>
    createdAt > latest ? createdAt : latest,
  );

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.create({
    data: {
      id: CIRCLE,
      orgId: REINTERSECT_ORG_ID,
      kind: "chat",
      name: CIRCLE,
      slug: CIRCLE,
      emoji: "💬",
      createdAt: SET_AT,
    },
  });
  yield* db.teamMessageBoardPost.createMany({
    data: Array.map(CONVERSATIONS, ({ id }) => ({
      id,
      teamId: CIRCLE,
      authorId: BRUNO_MEMBER_ID,
      title: EMPTY_DOCUMENT,
      content: EMPTY_DOCUMENT,
      fromChat: true,
      createdAt: SET_AT,
      updatedAt: SET_AT,
    })),
  });
  yield* db.conversationCard.createMany({
    data: Array.map(CONVERSATIONS, (conversation) => ({
      id: conversation.id,
      teamId: CIRCLE,
      titleText: conversation.id,
      phase: conversation.phase,
      phaseSource: "machine" as const,
      phaseChangedAt: latestChangeAt(conversation),
      engaged: true,
      createdAt: SET_AT,
    })),
  });
  yield* db.conversationStatusChange.createMany({
    data: Array.flatMap(CONVERSATIONS, ({ id: postId, changes }) =>
      Array.map(changes, ({ cause, createdAt, ...change }) => ({
        ...change,
        teamId: CIRCLE,
        postId,
        conversationId: postId,
        cause,
        source: cause === "person" ? ("person" as const) : ("machine" as const),
        evidenceAt: createdAt,
        createdAt,
      })),
    ),
  });
  yield* Effect.forEach(
    Array.filter(CONVERSATIONS, ({ decided }) => decided === true),
    ({ id: postId }) =>
      Effect.gen(function* () {
        yield* db.teamMessageBoardPostDecisionRun.create({
          data: { id: `${postId}-run`, postId, status: "published" },
        });
        yield* db.teamMessageBoardPostDecision.create({
          data: {
            id: `${postId}-decision`,
            postId,
            sourceRunId: `${postId}-run`,
            titleText: "Ship on Friday",
            summaryText: "Ship on Friday.",
            document: EMPTY_DOCUMENT,
          },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: { currentDecisionId: `${postId}-decision` },
        });
      }),
    { discard: true },
  );
});

const BY_ID = Order.mapInput(Order.string, ({ id }: { readonly id: string }) => id);

const readCards = Effect.flatMap(PrismaService, (db) =>
  db.conversationCard
    .findMany({
      where: { teamId: CIRCLE },
      select: { id: true, phase: true, phaseSource: true, phaseChangedAt: true },
    })
    .pipe(Effect.map((rows) => Array.sort(rows, BY_ID))),
);

const readChangeIds = Effect.flatMap(PrismaService, (db) =>
  db.conversationStatusChange.findMany({ where: { teamId: CIRCLE }, select: { id: true } }).pipe(
    Effect.map((rows) =>
      Array.sort(
        Array.map(rows, ({ id }) => id),
        Order.string,
      ),
    ),
  ),
);

const processRequest = (scope: BackfillScope = EVERYWHERE): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "circle", id: CIRCLE, workspaceIds: [], attributes: {} },
  checkpoint: null,
  itemId: createId(),
  runId: createId(),
});

const discover = (scope: BackfillScope) =>
  QuietSweepRestoreBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });

const testLayer = () => createAllDbsLayer({ seed: true });

describe("QuietSweepRestoreBackfill", () => {
  it.effect(
    "discovers circles where the sweep moved a Done or Decided conversation, inside the scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const everywhere = yield* discover(EVERYWHERE);
        const elsewhere = yield* discover({ kind: "workspaces", workspaceIds: ["elsewhere"] });

        expect(everywhere.items).toEqual([
          { kind: "circle", id: CIRCLE, workspaceIds: [REINTERSECT_ORG_ID], attributes: {} },
        ]);
        expect(elsewhere.items).toEqual([]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "puts swept Done and Decided conversations back and erases the sweep, once",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* QuietSweepRestoreBackfill.process(processRequest());
        const rerun = yield* QuietSweepRestoreBackfill.process(processRequest());

        expect(result).toEqual({
          status: "succeeded",
          metrics: { restored: 2, done: 1, decided: 1 },
        });
        expect(rerun).toEqual({ status: "skipped", reason: "nothing_swept" });
        expect(yield* readCards).toEqual([
          { id: "decided", phase: "decided", phaseSource: "machine", phaseChangedAt: SET_AT },
          {
            id: "decision-gone",
            phase: "quiet",
            phaseSource: "machine",
            phaseChangedAt: SWEPT_AT,
          },
          { id: "done", phase: "done", phaseSource: "person", phaseChangedAt: SET_AT },
          {
            id: "idle-discussing",
            phase: "quiet",
            phaseSource: "machine",
            phaseChangedAt: SWEPT_AT,
          },
          { id: "late", phase: "quiet", phaseSource: "machine", phaseChangedAt: AFTER },
          { id: "woken", phase: "quiet", phaseSource: "machine", phaseChangedAt: RESWEPT_AT },
        ]);
        expect(yield* readChangeIds).toEqual([
          "decided-set",
          "decision-gone-set",
          "decision-gone-sweep",
          "done-set",
          "idle-discussing-sweep",
          "late-set",
          "late-sweep",
          "woken-resweep",
          "woken-set",
          "woken-sweep",
          "woken-wake",
        ]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a circle outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* QuietSweepRestoreBackfill.process(
          processRequest({ kind: "workspaces", workspaceIds: ["elsewhere"] }),
        );

        expect(result).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(yield* readChangeIds).toContain("done-sweep");
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
