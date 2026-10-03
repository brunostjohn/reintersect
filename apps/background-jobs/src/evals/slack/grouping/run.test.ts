import type { CircleNameVerdict, GroupingRunOptions } from "#evals/slack/grouping/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option, Schema } from "effect";
import { renderGroupingComparison } from "#evals/slack/grouping/compare";
import {
  SLACK_GROUPING_JUDGE_MODEL,
  SLACK_GROUPING_JUDGE_PROMPT_VERSION,
  SLACK_GROUPING_JUDGE_REASONING,
} from "#evals/slack/grouping/judge";
import {
  OFFLINE_NAMING_MODEL,
  OFFLINE_STUBS,
  OfflineGroupingLayer,
} from "#evals/slack/grouping/offline";
import { evaluateGroupingCorpus } from "#evals/slack/grouping/run";
import { summarizeGroupingRun } from "#evals/slack/grouping/summary";
import { describeIdentity, renderGroupingRunTable } from "#evals/slack/grouping/table";
import { GroupingArtifactHeaderSchema } from "#evals/slack/grouping/types";
import { SLACK_GROUPING_CORPUS_VERSION } from "#evals/slack/workspace/generator";

const OFFLINE_RUN: GroupingRunOptions = {
  sizes: [120],
  seeds: [1],
  reveal: "sample",
  sweepPages: Option.none(),
  probeBudget: Option.none(),
  probe: true,
  offline: true,
  namingModel: Option.none(),
  namingProviderOrder: Option.none(),
  namingReasoningEffort: Option.none(),
  escalation: Option.none(),
  escalationModel: Option.none(),
  escalationProviderOrder: Option.none(),
  escalationReasoningEffort: Option.none(),
  embeddingModel: Option.none(),
  embeddings: false,
  stubs: OFFLINE_STUBS,
  judge: false,
  out: Option.none(),
};

describe("offline grouping eval", () => {
  it.effect("scores the 120 channel workspace before and after the probe", () =>
    Effect.gen(function* () {
      const artifact = yield* evaluateGroupingCorpus(OFFLINE_RUN);
      const header = yield* Schema.decodeUnknown(GroupingArtifactHeaderSchema)(
        JSON.parse(JSON.stringify(artifact)),
      );
      const [workspace] = artifact.workspaces;
      const passes = Array.map(workspace?.passes ?? [], (pass) => pass.pass);

      expect(artifact.failures).toEqual([]);
      expect(artifact.identity).toMatchObject({
        offline: true,
        corpusVersion: SLACK_GROUPING_CORPUS_VERSION,
        reveal: "sample",
        sweepBudgets: [{ size: 120, sweepPages: 22, probeBudget: 22 }],
        stubs: OFFLINE_STUBS,
        namingModel: OFFLINE_NAMING_MODEL,
        namingProviderOrder: null,
        namingReasoningEffort: null,
        classifier: "none",
        escalationModel: null,
        escalationProviderOrder: null,
        escalationReasoningEffort: null,
        allowProviderFallbacks: false,
        embeddingModel: null,
        judge: null,
      });
      expect(artifact.workspaces).toHaveLength(1);
      expect(workspace?.channels).toBe(120);
      expect(workspace?.sweep).toMatchObject({ pages: 22, probed: 22 });
      expect(passes).toEqual(["initial", "probed"]);
      expect(workspace?.passes[0]?.changes).toBeNull();
      expect(workspace?.passes[1]?.changes).not.toBeNull();
      Array.forEach(workspace?.passes ?? [], (pass) => {
        expect(pass.score.coverage.everyChannelOnce).toBe(true);
        expect(pass.score.placement.placeable).toBeGreaterThan(0);
        expect(pass.score.flags.placed).toBeGreaterThan(0);
        expect(pass.score.pairwise.f1).toBeGreaterThanOrEqual(0);
        expect(pass.score.pairwise.f1).toBeLessThanOrEqual(1);
        expect(pass.costUsd).toBe(0);
        expect(pass.judge).toBeNull();
        expect(pass.models).toEqual({
          naming: OFFLINE_NAMING_MODEL,
          escalation: null,
          embedding: null,
        });
      });
      expect(Array.map(header.summary, (row) => [row.size, row.pass, row.workspaces])).toEqual([
        [120, "initial", 1],
        [120, "probed", 1],
      ]);
      expect(header.summary[0]?.pairwiseF1).toBe(workspace?.passes[0]?.score.pairwise.f1);
      expect(header.summary[0]?.placementCoverage).toBe(
        workspace?.passes[0]?.score.placement.coverage,
      );
      expect(header.summary[0]?.sweepDays).toBe(workspace?.sweep?.coveredDays);
      expect(header.summary[0]?.structuralFailures).toBe(0);
      expect(header.summary[0]?.judge).toBeNull();
      expect(Array.map(header.gates, ({ pass, gate }) => `${pass} ${gate}`)).toEqual([
        "initial structural failures",
        "initial placement coverage",
        "initial inactive precision",
        "initial bot feed recall",
        "initial bot feed precision",
        "probed structural failures",
        "probed placement coverage",
        "probed inactive precision",
        "probed bot feed recall",
        "probed bot feed precision",
      ]);

      const table = renderGroupingRunTable({ artifact, artifactPath: "run.json" });
      const comparison = renderGroupingComparison({
        baselinePath: "a.json",
        baseline: header,
        candidatePath: "b.json",
        candidate: header,
      });

      expect(table).toMatch(/120\s+initial/);
      expect(table).toContain("stubbed naming,escalation");
      expect(table).toContain("escalation none");
      expect(table).toContain("artifact run.json");
      expect(table).toContain("reveal sample  sweep 22 pages, 22 probes  probe yes");
      expect(table).toMatch(/^gates (PASS|FAIL) \(\d+ (of 10 )?checks\)$/m);
      expect(comparison).toContain("120 initial");
      expect(comparison).toContain("pairwise F1");
      expect(comparison).toContain("placement coverage");
      expect(comparison).not.toContain("warning");
      expect(
        renderGroupingComparison({
          baselinePath: "a.json",
          baseline: header,
          candidatePath: "b.json",
          candidate: {
            ...header,
            identity: {
              ...header.identity,
              sweepBudgets: [{ size: 120, sweepPages: 10, probeBudget: 22 }],
            },
          },
        }),
      ).toContain("warning: the runs differ in sweep budget");
    }).pipe(Effect.provide(OfflineGroupingLayer)),
  );

  it.effect("scales the sweep budget with the workspace size unless a flag overrides it", () =>
    Effect.gen(function* () {
      const scaled = yield* evaluateGroupingCorpus({
        ...OFFLINE_RUN,
        probe: false,
        sizes: [120, 400],
      });
      const overridden = yield* evaluateGroupingCorpus({
        ...OFFLINE_RUN,
        probe: false,
        sizes: [120, 400],
        sweepPages: Option.some(5),
      });
      const unswept = yield* evaluateGroupingCorpus({
        ...OFFLINE_RUN,
        probe: false,
        reveal: "export",
      });

      expect(scaled.identity.sweepBudgets).toEqual([
        { size: 120, sweepPages: 22, probeBudget: 22 },
        { size: 400, sweepPages: 50, probeBudget: 50 },
      ]);
      expect(Array.map(scaled.workspaces, ({ sweep }) => [sweep?.pages, sweep?.probed])).toEqual([
        [22, 22],
        [50, 50],
      ]);
      expect(describeIdentity(scaled.identity)).toContain(
        "reveal sample  sweep 120: 22 pages, 22 probes; 400: 50 pages, 50 probes  probe no",
      );
      expect(overridden.identity.sweepBudgets).toEqual([
        { size: 120, sweepPages: 5, probeBudget: 22 },
        { size: 400, sweepPages: 5, probeBudget: 50 },
      ]);
      expect(Array.map(overridden.workspaces, ({ sweep }) => sweep?.pages)).toEqual([5, 5]);
      expect(
        describeIdentity({
          ...overridden.identity,
          sweepBudgets: [
            { size: 120, sweepPages: 5, probeBudget: 9 },
            { size: 400, sweepPages: 5, probeBudget: 9 },
          ],
        }),
      ).toContain("reveal sample  sweep 5 pages, 9 probes  probe no");
      expect(unswept.identity.sweepBudgets).toBeNull();
      expect(describeIdentity(unswept.identity)).toContain("reveal export  probe no");
    }).pipe(Effect.provide(OfflineGroupingLayer)),
  );

  it.effect("summarizes name judge verdicts per size and pass and compares them", () =>
    Effect.gen(function* () {
      const artifact = yield* evaluateGroupingCorpus({
        ...OFFLINE_RUN,
        probe: false,
        reveal: "none",
      });
      const judged = (verdicts: ReadonlyArray<CircleNameVerdict | null>, costUsd: number) => {
        const workspaces = Array.map(artifact.workspaces, (workspace) => ({
          ...workspace,
          passes: Array.map(workspace.passes, (pass) => ({
            ...pass,
            judge: {
              circles: Array.map(verdicts, (verdict, index) => ({
                name: `Circle ${index}`,
                emoji: "🙂",
                description: "",
                gold: "team:a",
                channels: 2,
                verdict,
              })),
              costUsd,
            },
          })),
        }));

        return {
          ...artifact,
          identity: {
            ...artifact.identity,
            judge: {
              model: SLACK_GROUPING_JUDGE_MODEL,
              reasoningEffort: SLACK_GROUPING_JUDGE_REASONING,
              promptVersion: SLACK_GROUPING_JUDGE_PROMPT_VERSION,
            },
          },
          summary: summarizeGroupingRun({
            sizes: [120],
            passes: ["initial"],
            workspaces,
            failures: [],
          }),
          workspaces,
        };
      };
      const baseline = judged(
        [{ recognisable: 4, generic: false }, { recognisable: 2, generic: true }, null],
        0.01,
      );
      const candidate = judged(
        [
          { recognisable: 5, generic: false },
          { recognisable: 5, generic: false },
        ],
        0.02,
      );

      expect(baseline.summary[0]?.judge).toEqual({
        mean: 3,
        genericRate: 0.5,
        judged: 2,
        unjudged: 1,
        costUsd: 0.01,
      });

      const table = renderGroupingRunTable({ artifact: baseline, artifactPath: "run.json" });
      const comparison = renderGroupingComparison({
        baselinePath: "a.json",
        baseline,
        candidatePath: "b.json",
        candidate,
      });

      expect(table).toContain(`judge ${SLACK_GROUPING_JUDGE_MODEL} reasoning low`);
      expect(table).toMatch(/3\.00\s+0\.50\s+0\.0100$/m);
      expect(comparison).toMatch(/judge mean 1-5\s+3\s+5\s+\+2/);
      expect(comparison).toMatch(/generic name rate\s+0\.500\s+0\s+-0\.500/);
      expect(comparison).not.toContain("warning");
    }).pipe(Effect.provide(OfflineGroupingLayer)),
  );

  it.effect("records stubbed stages of an online run and warns when they differ", () =>
    Effect.gen(function* () {
      const artifact = yield* evaluateGroupingCorpus({
        ...OFFLINE_RUN,
        offline: false,
        probe: false,
        stubs: { naming: true, escalation: true },
      });
      const header = yield* Schema.decodeUnknown(GroupingArtifactHeaderSchema)(
        JSON.parse(JSON.stringify(artifact)),
      );
      const liveNaming = {
        ...header,
        identity: { ...header.identity, stubs: { naming: false, escalation: true } },
      };

      expect(artifact.identity).toMatchObject({
        offline: false,
        stubs: { naming: true, escalation: true },
        namingModel: OFFLINE_NAMING_MODEL,
        namingProviderOrder: null,
        namingReasoningEffort: null,
        classifier: "none",
        jevModel: null,
        escalationModel: null,
        escalationProviderOrder: null,
        escalationReasoningEffort: null,
      });
      expect(
        renderGroupingComparison({
          baselinePath: "a.json",
          baseline: header,
          candidatePath: "b.json",
          candidate: liveNaming,
        }),
      ).toContain("warning: the runs differ in stubbed stages");
    }).pipe(Effect.provide(OfflineGroupingLayer)),
  );

  it.effect("says whether a provider order is pinned in the run description", () =>
    Effect.gen(function* () {
      const artifact = yield* evaluateGroupingCorpus({ ...OFFLINE_RUN, probe: false });
      const routed = {
        ...artifact.identity,
        stubs: { naming: false, escalation: true },
        namingModel: "openai/gpt-oss-120b",
        namingProviderOrder: ["cerebras"],
      };

      expect(describeIdentity(routed)).toContain("naming openai/gpt-oss-120b via cerebras pinned");
      expect(describeIdentity({ ...routed, allowProviderFallbacks: true })).toContain(
        "via cerebras then any",
      );
    }).pipe(Effect.provide(OfflineGroupingLayer)),
  );
});
