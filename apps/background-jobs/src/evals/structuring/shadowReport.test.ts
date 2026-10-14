import type { ShadowPlacementRow } from "#evals/structuring/types";
import { describe, expect, it } from "@effect/vitest";
import { Either, Option } from "effect";
import { parseStructuringCommand } from "#evals/structuring/args";
import { renderShadowReport } from "#evals/structuring/shadowReportRender";
import { buildShadowReport } from "#evals/structuring/shadowReportScore";

const BASE_MS = Date.parse("2026-10-08T09:00:00.000Z");

const PLACE_AT = BASE_MS + 5000;

const RECHECK_AT = BASE_MS + 60_000;

interface RowFixture extends Partial<ShadowPlacementRow> {
  readonly messageId: string;
  readonly requestKey: string;
  readonly role: ShadowPlacementRow["role"];
}

const row = ({ messageId, requestKey, role, ...overrides }: RowFixture): ShadowPlacementRow => ({
  id: `${requestKey}-${messageId}-${role}`,
  teamId: "team-1",
  messageId,
  messageAtMs: BASE_MS,
  requestKey,
  pass: "place",
  role,
  pipeline: role === "primary" ? "frontier" : "cascade",
  provider: role === "primary" ? "openrouter" : "rules",
  source: "structurer",
  chosen: null,
  chosenNew: false,
  provisional: false,
  outcome: role === "primary" ? "applied" : "logged",
  batchPosition: null,
  latencyMs: null,
  costUsd: null,
  atMs: PLACE_AT,
  ...overrides,
});

const frontier = (fixture: Omit<RowFixture, "role">) =>
  row({ role: "primary", costUsd: 0.003, ...fixture });

const cascade = (fixture: Omit<RowFixture, "role">) => row({ role: "shadow", ...fixture });

const ROWS = [
  frontier({ messageId: "m1", requestKey: "rq1", chosen: "post-1", latencyMs: 4000 }),
  cascade({ messageId: "m1", requestKey: "rq1", chosen: "post-1", latencyMs: 40 }),
  frontier({ messageId: "m2", requestKey: "rq1", chosen: "post-9", chosenNew: true }),
  cascade({ messageId: "m2", requestKey: "rq1", chosen: "new:1", batchPosition: 1 }),
  frontier({ messageId: "m3", requestKey: "rq1" }),
  cascade({ messageId: "m3", requestKey: "rq1", outcome: "failed" }),
  frontier({
    messageId: "m3",
    requestKey: "rq2",
    pass: "recheck",
    chosen: "post-1",
    latencyMs: 3000,
    atMs: RECHECK_AT,
  }),
  cascade({
    messageId: "m3",
    requestKey: "rq2",
    pass: "recheck",
    chosen: "post-1",
    provisional: true,
    atMs: RECHECK_AT,
  }),
  frontier({ messageId: "m4", requestKey: "rq3", chosen: "post-1", latencyMs: 2000 }),
  cascade({ messageId: "m4", requestKey: "rq3", chosen: "smalltalk" }),
  row({
    messageId: "m4",
    requestKey: "correction-1",
    role: "primary",
    pass: "correction",
    pipeline: "person",
    provider: "person",
    source: "person",
    atMs: BASE_MS + 120_000,
  }),
];

const report = buildShadowReport({ rows: ROWS, corrections: [{ kind: "unfile", messages: 1 }] });

describe("structuring shadow report", () => {
  it("scores each pipeline's escalation, cost per 1,000 messages and call latency", () => {
    expect(report).toMatchObject({ rows: 11, messages: 4, circles: 1 });
    expect(report.pipelines.frontier).toMatchObject({
      rows: 5,
      messages: 4,
      escalationRate: 0,
      unavailableRate: 0,
      callLatency: { count: 3, p50Ms: 3000, p95Ms: 4000 },
    });
    expect(report.pipelines.frontier?.costUsd).toBeCloseTo(0.015, 10);
    expect(report.pipelines.frontier?.costPer1kMessages).toBeCloseTo(3.75, 10);
    expect(report.pipelines.cascade).toMatchObject({ rows: 5, escalationRate: 0.25, costUsd: 0 });
  });

  it("counts a new conversation on both sides as agreement, per pass", () => {
    expect(report.agreement).toEqual({
      pairs: 4,
      agreement: 0.75,
      byPass: {
        place: { pairs: 3, agreement: 2 / 3 },
        recheck: { pairs: 1, agreement: 1 },
      },
    });
  });

  it("scores the cascade's final labels against the frontier's with EM-F1", () => {
    expect(report.cascadeAgainstFrontier.messages).toBe(4);
    expect(report.cascadeAgainstFrontier.accuracy).toBe(0.75);
    expect(report.cascadeAgainstFrontier.emF1.f1).toBe(0);
    expect(report.cascadeAgainstFrontier.emF1WithSingletons.f1).toBeCloseTo(40, 6);
  });

  it("measures first and final label latency from the message", () => {
    expect(report.labelLatency.frontier).toEqual({
      first: { count: 4, p50Ms: 5000, p95Ms: 5000 },
      final: { count: 4, p50Ms: 5000, p95Ms: 60_000 },
    });
  });

  it("scores each pipeline against the person correction that followed it", () => {
    expect(report.corrections).toEqual({
      personRows: 1,
      correctedMessages: 1,
      correctionRate: 0.25,
      byKind: { unfile: 1 },
      accuracy: {
        frontier: { scored: 1, correct: 0, accuracy: 0 },
        cascade: { scored: 1, correct: 1, accuracy: 1 },
      },
    });
  });

  it("renders the integrity counts and the reference gates", () => {
    const text = renderShadowReport("structuring shadow report", report);

    expect(text).toContain("11 log rows, 4 messages, 1 circles");
    expect(text).toContain("agreement (primary vs shadow): 0.750 over 4 pairs");
    expect(text).toContain("reference gates (plan)");
  });

  it("parses the shadow-report flags", () => {
    expect(
      Either.getOrThrow(
        parseStructuringCommand("shadow-report", ["--since=2026-10-01", "--team=team-1"]),
      ),
    ).toEqual({
      _tag: "shadowReport",
      options: {
        since: Option.some("2026-10-01"),
        until: Option.none(),
        teamId: Option.some("team-1"),
        organizationId: Option.none(),
        out: Option.none(),
      },
    });
    expect(Either.isLeft(parseStructuringCommand("shadow-report", ["--since=yesterday"]))).toBe(
      true,
    );
  });
});
