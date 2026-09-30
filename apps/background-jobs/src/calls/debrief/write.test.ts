import type { CallDebrief, CallDebriefWireGeneration } from "@reintersect/calls";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { CALL_DEBRIEF_PROMPT_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { MeilisearchTestLayer, PosthogTest } from "@reintersect/effect/test";
import { ALL_HANDS_TEAM_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, TestClock } from "effect";
import { beforeEach, vi } from "vitest";
import { WriteCallDebrief } from "#jobs/writeCallDebrief";
import { storeCallDebrief } from "./store";
import {
  DEBRIEF_CALL_ID,
  SUMMARY_AT,
  seedDebriefCall,
  seedMemory,
  vendorSummary,
} from "./testFixtures";

const model = vi.hoisted(() => ({
  responses: [] as unknown[],
  prompts: [] as string[],
}));

const flags = vi.hoisted(() => ({ extras: true }));

vi.mock("#ai", async (importOriginal) => {
  const { Effect: EffectModule } = await import("effect");
  const original = await importOriginal<typeof import("#ai")>();

  return {
    ...original,
    generateObject: ({ prompt }: { prompt: string }) =>
      EffectModule.suspend(() => {
        const value = model.responses[model.prompts.length];
        model.prompts.push(prompt);

        return EffectModule.succeed({
          value,
          usage: { inputTokens: 100, outputTokens: 20 },
          costUsd: 0.001,
        });
      }),
  };
});

vi.mock("#memory/extrasFlag", async (importOriginal) => {
  const { Effect: EffectModule } = await import("effect");

  return {
    ...(await importOriginal<typeof import("#memory/extrasFlag")>()),
    memoryExtrasOn: () => EffectModule.succeed(flags.extras),
  };
});

const OpenRouterUnused = Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never);

const TEST_LAYER = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  MeilisearchTestLayer,
  AiObservabilityDisabled,
  OpenRouterUnused,
);

const NOW = Date.parse("2026-09-29T16:00:00.000Z");

const EMPTY_DEBRIEF: CallDebrief = { schemaVersion: 1, lede: null, annotations: [], carried: [] };

const CITED: CallDebriefWireGeneration = {
  lede: {
    text: "Northwind raised the seat price to $18 from $15 on Sep 2. The SOC 2 report is past due.",
    cites: ["mem_1", "mem_2", "s2"],
  },
  annotations: [
    {
      ref: "t0.i0",
      kind: "changed",
      text: "Up from $15 per seat quoted on Sep 2.",
      cites: ["s2", "mem_1"],
    },
    { ref: "t0.i9", kind: "history", text: "Points at nothing.", cites: ["mem_1"] },
  ],
};

const seedVendorMemory = Effect.gen(function* () {
  yield* seedMemory({
    id: "pricenew",
    kind: "knowledge",
    tag: "counterpart_fact",
    text: "Northwind quoted $18 per seat per month.",
    organisations: ["Northwind"],
    source: "this",
  });
  yield* seedMemory({
    id: "priceold",
    kind: "knowledge",
    tag: "counterpart_fact",
    text: "Northwind quoted $15 per seat per month.",
    organisations: ["Northwind"],
    supersededById: "pricenew",
  });
  yield* seedMemory({
    id: "soc2open",
    kind: "commitment",
    tag: "counterpart_promise",
    text: "Alex sends the SOC 2 report.",
    organisations: ["Northwind"],
    dueAt: new Date("2026-09-20T00:00:00.000Z"),
  });
});

const runJob = Effect.gen(function* () {
  yield* TestClock.setTime(NOW);
  yield* WriteCallDebrief.run({ callId: DEBRIEF_CALL_ID }, Option.none());
});

const storedDebrief = Effect.flatMap(PrismaService, (db) =>
  db.callDebrief.findUnique({ where: { callId: DEBRIEF_CALL_ID } }),
);

const debriefEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filter(events, ({ event }) => event === "call_debrief_written");
});

describe("WriteCallDebrief", () => {
  beforeEach(() => {
    model.responses = [];
    model.prompts = [];
    flags.extras = true;
  });

  it.effect(
    "stores only cited lines with the carried ledger and captures the outcome",
    () =>
      Effect.gen(function* () {
        model.responses = [CITED];
        yield* seedDebriefCall({ summary: vendorSummary() });
        yield* seedVendorMemory;

        yield* runJob;

        const row = yield* storedDebrief;

        expect(model.prompts).toHaveLength(1);
        expect(model.prompts[0]).toContain("Northwind quoted $15 per seat per month.");
        expect(model.prompts[0]).toContain('Never use "consistency".');
        expect(row).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          teamId: ALL_HANDS_TEAM_ID,
          promptVersion: CALL_DEBRIEF_PROMPT_VERSION,
          model: expect.any(String),
          debrief: {
            schemaVersion: 1,
            lede: { cites: ["mem_priceold", "mem_soc2open", "s2"] },
            annotations: [
              {
                target: { _tag: "item", topic: 0, item: 0 },
                kind: "changed",
                cites: ["mem_priceold", "s2"],
              },
            ],
            carried: [
              {
                memoryId: "soc2open",
                side: "them",
                due: "2026-09-20",
                overdue: true,
                source: { callId: "debriefearlier" },
              },
            ],
          },
        });
        expect(yield* debriefEvents).toStrictEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              $insert_id: `call-debrief-${DEBRIEF_CALL_ID}-${SUMMARY_AT.getTime()}`,
              call_id: DEBRIEF_CALL_ID,
              lede: true,
              annotation_count: 1,
              carried_count: 1,
            }),
          }),
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "replaces the debrief on a retry and when a newer summary lands",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        model.responses = [CITED, CITED, { lede: null, annotations: [] }];
        yield* seedDebriefCall({ summary: vendorSummary() });
        yield* seedVendorMemory;

        yield* runJob;
        yield* runJob;

        expect(yield* db.callDebrief.count({ where: { callId: DEBRIEF_CALL_ID } })).toBe(1);

        const newerSummaryAt = new Date(SUMMARY_AT.getTime() + 60_000);

        yield* db.call.update({
          where: { id: DEBRIEF_CALL_ID },
          data: { summaryAt: newerSummaryAt, summary: vendorSummary({ headline: "Regenerated" }) },
        });
        yield* runJob;

        const row = yield* storedDebrief;
        const insertIds = Array.map(
          yield* debriefEvents,
          ({ properties }) => properties?.$insert_id,
        );

        expect(model.prompts).toHaveLength(3);
        expect(row?.debrief).toMatchObject({
          lede: null,
          annotations: [],
          carried: [{ memoryId: "soc2open" }],
        });
        expect(insertIds).toStrictEqual([
          `call-debrief-${DEBRIEF_CALL_ID}-${SUMMARY_AT.getTime()}`,
          `call-debrief-${DEBRIEF_CALL_ID}-${SUMMARY_AT.getTime()}`,
          `call-debrief-${DEBRIEF_CALL_ID}-${newerSummaryAt.getTime()}`,
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the stored debrief when analytics delivery fails",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        model.responses = [CITED];
        yield* seedDebriefCall({ summary: vendorSummary() });
        yield* seedVendorMemory;
        yield* posthog.failCaptures;

        yield* runJob;

        expect(yield* storedDebrief).not.toBeNull();
        expect(yield* debriefEvents).toStrictEqual([]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "clears a stale debrief without calling the model when memory has nothing to add",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedDebriefCall({ summary: vendorSummary() });
        yield* db.callDebrief.create({
          data: {
            callId: DEBRIEF_CALL_ID,
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            debrief: EMPTY_DEBRIEF,
            promptVersion: "older",
          },
        });

        yield* runJob;

        expect(model.prompts).toStrictEqual([]);
        expect(yield* storedDebrief).toBeNull();
        expect(yield* debriefEvents).toStrictEqual([]);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "does nothing while memory extras are off",
    () =>
      Effect.gen(function* () {
        flags.extras = false;
        model.responses = [CITED];
        yield* seedDebriefCall({ summary: vendorSummary() });
        yield* seedVendorMemory;

        yield* runJob;

        expect(model.prompts).toStrictEqual([]);
        expect(yield* storedDebrief).toBeNull();
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it.effect(
    "waits for a ready summary",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        model.responses = [CITED];
        yield* seedDebriefCall({ summary: vendorSummary() });
        yield* seedVendorMemory;
        yield* db.call.update({
          where: { id: DEBRIEF_CALL_ID },
          data: { processingStatus: "summarizing" },
        });

        yield* runJob;

        yield* db.call.update({
          where: { id: DEBRIEF_CALL_ID },
          data: { processingStatus: "ready", summary: Prisma.DbNull },
        });

        yield* runJob;

        expect(model.prompts).toStrictEqual([]);
        expect(yield* storedDebrief).toBeNull();
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );
});

describe("storeCallDebrief", () => {
  it.effect(
    "never writes a debrief drafted from a summary that has since been replaced",
    () =>
      Effect.gen(function* () {
        yield* seedDebriefCall({ summary: vendorSummary() });

        const outcome = yield* storeCallDebrief({
          callId: DEBRIEF_CALL_ID,
          organizationId: REINTERSECT_ORG_ID,
          teamId: ALL_HANDS_TEAM_ID,
          summaryAt: new Date(SUMMARY_AT.getTime() - 60_000),
          debrief: Option.some(EMPTY_DEBRIEF),
          model: "test/model",
        });

        expect(outcome).toBe("superseded");
        expect(yield* storedDebrief).toBeNull();
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );
});
