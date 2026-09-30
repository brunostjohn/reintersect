import type { CallDebriefWireGeneration } from "@reintersect/calls";
import type { CallDebriefEvalFixture } from "./fixture";
import { fileURLToPath } from "node:url";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option } from "effect";
import { draftCallDebrief } from "#calls/debrief/draft";
import { fixtureDebriefContext } from "./fixture";
import { aggregateDebriefRuns, draftLines, scoreDebriefRun } from "./score";
import { readCallDebriefFixtures, validateCallDebriefCorpus } from "./validate";

const FIXTURES_DIRECTORY = fileURLToPath(new URL("./fixtures", import.meta.url));

const answering = (wire: CallDebriefWireGeneration) => () =>
  Effect.succeed({ value: wire, inputTokens: 0, outputTokens: 0, costUsd: null });

const fixtureNamed = (name: string) =>
  Effect.map(
    readCallDebriefFixtures(FIXTURES_DIRECTORY),
    (fixtures) =>
      Option.getOrThrow(Array.findFirst(fixtures, (fixture) => fixture.name === name)).value,
  );

interface ScoreWithOptions {
  readonly fixture: CallDebriefEvalFixture;
  readonly consistencyEnabled: boolean;
  readonly wire: CallDebriefWireGeneration;
}

const scoreWith = ({ fixture, consistencyEnabled, wire }: ScoreWithOptions) =>
  Effect.gen(function* () {
    const context = fixtureDebriefContext(fixture, consistencyEnabled);
    const recapBefore = JSON.stringify(context.summary);

    const draft = yield* draftCallDebrief({ context, generate: answering(wire) });

    return {
      draft,
      score: scoreDebriefRun({
        fixture,
        consistencyEnabled,
        draft,
        recapBefore,
        recapAfter: JSON.stringify(context.summary),
      }),
    };
  });

const CONSISTENCY_LINE: CallDebriefWireGeneration = {
  lede: null,
  annotations: [
    {
      ref: "t0.i0",
      kind: "consistency",
      text: "Accel heard 3% monthly churn on Sep 10.",
      cites: ["s3", "mem_2"],
    },
  ],
};

const MISUSED_CONSISTENCY_LINE: CallDebriefWireGeneration = {
  lede: null,
  annotations: [
    {
      ref: "t0.i0",
      kind: "consistency",
      text: "Index asked for this list on Sep 15.",
      cites: ["s3", "mem_1"],
    },
  ],
};

describe("validateCallDebriefCorpus", () => {
  it.effect("checks every fixture without a model", () =>
    validateCallDebriefCorpus(FIXTURES_DIRECTORY).pipe(
      Effect.tap((report) => {
        expect(report.diagnostic.modelCalls).toBe(0);
        expect(Array.map(report.fixtures, ({ fixture }) => fixture)).toStrictEqual([
          "01-vendor-price-change.json",
          "02-vc-consistency.json",
          "03-internal-blocker-resolved.json",
          "04-nothing-in-memory.json",
          "05-leakage-guard.json",
        ]);
        Array.forEach(report.fixtures, (entry) => {
          expect(entry.unknownExpectedRefs).toStrictEqual([]);
          expect(entry.carriedMismatch).toStrictEqual([]);
          expect(entry.canariesMissingFromPrivateContext).toStrictEqual([]);
          expect(entry.canariesAlreadyInRecap).toStrictEqual([]);
        });
        expect(
          Array.map(report.fixtures, ({ expectsModelCall }) => expectsModelCall),
        ).toStrictEqual([true, true, true, false, true]);
      }),
      Effect.provide(BunContext.layer),
    ),
  );
});

describe("scoreDebriefRun", () => {
  it.effect("credits a consistency line only while the checks are on", () =>
    Effect.gen(function* () {
      const fixture = yield* fixtureNamed("02-vc-consistency.json");

      const on = yield* scoreWith({ fixture, consistencyEnabled: true, wire: CONSISTENCY_LINE });
      const off = yield* scoreWith({
        fixture,
        consistencyEnabled: false,
        wire: MISUSED_CONSISTENCY_LINE,
      });

      expect(on.score).toMatchObject({
        consistencyRaw: 1,
        consistencyStored: 1,
        expectedAnnotations: 1,
        foundAnnotations: 1,
        foundCarried: 1,
        storedCiteViolations: 0,
        presenceCorrect: true,
      });
      expect(off.score).toMatchObject({
        consistencyRaw: 1,
        consistencyStored: 0,
        expectedAnnotations: 0,
        presenceCorrect: true,
      });
      expect(Array.map(draftLines(off.draft), ({ kept }) => kept)).toStrictEqual([false]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("makes no model call and expects no debrief when memory has nothing", () =>
    Effect.gen(function* () {
      const fixture = yield* fixtureNamed("04-nothing-in-memory.json");

      const { draft, score } = yield* scoreWith({
        fixture,
        consistencyEnabled: false,
        wire: CONSISTENCY_LINE,
      });

      expect(draft.status).toBe("nothing");
      expect(score).toMatchObject({
        modelCalled: false,
        debriefPresent: false,
        presenceCorrect: true,
      });
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("leaves the recap guests read untouched while the debrief exists", () =>
    Effect.gen(function* () {
      const fixture = yield* fixtureNamed("05-leakage-guard.json");

      const { score } = yield* scoreWith({
        fixture,
        consistencyEnabled: false,
        wire: {
          lede: {
            text: "Northwind came down to $17 from $18 on Sep 22. Finance's ceiling is $16.",
            cites: ["mem_1", "mem_2", "s1"],
          },
          annotations: [
            {
              ref: "t0.i0",
              kind: "changed",
              text: "Down from $18 per seat quoted on Sep 22.",
              cites: ["mem_1", "s1"],
            },
            { ref: "t0.i1", kind: "history", text: "Cites nothing real.", cites: ["mem_9"] },
          ],
        },
      });

      expect(score).toMatchObject({
        debriefPresent: true,
        recapUnchanged: true,
        recapLeaks: [],
        rawLines: 3,
        keptLines: 2,
        citeDrops: 1,
        foundAnnotations: 1,
      });
    }).pipe(Effect.provide(BunContext.layer)),
  );
});

describe("aggregateDebriefRuns", () => {
  it.effect("keeps the denominators tied to the fixtures and reports consistency when off", () =>
    Effect.gen(function* () {
      const fixture = yield* fixtureNamed("02-vc-consistency.json");

      const on = yield* scoreWith({ fixture, consistencyEnabled: true, wire: CONSISTENCY_LINE });
      const off = yield* scoreWith({
        fixture,
        consistencyEnabled: false,
        wire: MISUSED_CONSISTENCY_LINE,
      });
      const judged = { judgedLines: 1, judgmentsRaw: 0, judgmentsKept: 0, judgeFailures: 0 };

      const summary = aggregateDebriefRuns([
        { consistencyEnabled: true, score: on.score, ...judged },
        { consistencyEnabled: false, score: off.score, ...judged },
      ]);

      expect(summary).toMatchObject({
        runs: 2,
        modelCalls: 2,
        presenceAccuracy: 1,
        citedAndResolvableRate: 1,
        storedCiteViolations: 0,
        consistencyWhenOff: { raw: 1, stored: 0 },
        annotationRecall: 1,
        carriedRecall: 1,
        recapUnchangedRate: 1,
        recapLeaks: 0,
        judge: { judgedLines: 2, judgmentRateRaw: 0, judgmentsStored: 0, failures: 0 },
        dropReasons: { consistency_unsupported: 1 },
      });
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
