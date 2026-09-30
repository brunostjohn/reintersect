import { ModelProvider } from "@reintersect/database";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { readUsageSnapshot } from "./usageHeaders";

const ANTHROPIC_MAX_CAPTURE = {
  "anthropic-ratelimit-unified-5h-reset": "1790792400",
  "anthropic-ratelimit-unified-5h-status": "allowed",
  "anthropic-ratelimit-unified-5h-utilization": "0.51",
  "anthropic-ratelimit-unified-7d-reset": "1791288000",
  "anthropic-ratelimit-unified-7d-status": "allowed",
  "anthropic-ratelimit-unified-7d-utilization": "0.14",
  "anthropic-ratelimit-unified-fallback": "available",
  "anthropic-ratelimit-unified-fallback-percentage": "0.5",
  "anthropic-ratelimit-unified-overage-disabled-reason": "org_level_disabled",
  "anthropic-ratelimit-unified-overage-status": "rejected",
  "anthropic-ratelimit-unified-representative-claim": "five_hour",
  "anthropic-ratelimit-unified-reset": "1790792400",
  "anthropic-ratelimit-unified-status": "allowed",
};

const ANTHROPIC_FABLE_REJECTION = {
  "anthropic-ratelimit-unified-status": "rejected",
  "anthropic-ratelimit-unified-overage-status": "rejected",
  "anthropic-ratelimit-unified-representative-claim": "seven_day_overage_included",
  "anthropic-ratelimit-unified-5h-status": "allowed",
  "anthropic-ratelimit-unified-5h-utilization": "0.36",
  "anthropic-ratelimit-unified-7d-status": "allowed_warning",
  "anthropic-ratelimit-unified-7d-utilization": "0.88",
  "anthropic-ratelimit-unified-7d_oi-status": "rejected",
  "anthropic-ratelimit-unified-7d_oi-utilization": "1.0",
  "anthropic-ratelimit-unified-7d_oi-reset": "1790964000",
  "anthropic-ratelimit-unified-7d_oi-surpassed-threshold": "1.0",
};

const CODEX_PRO_CAPTURE = {
  "x-codex-active-limit": "premium",
  "x-codex-credits-balance": "62500",
  "x-codex-credits-has-credits": "True",
  "x-codex-credits-unlimited": "False",
  "x-codex-plan-type": "pro",
  "x-codex-primary-over-secondary-limit-percent": "0",
  "x-codex-primary-reset-after-seconds": "290731",
  "x-codex-primary-reset-at": "1791068737",
  "x-codex-primary-used-percent": "96",
  "x-codex-primary-window-minutes": "10080",
  "x-codex-secondary-reset-after-seconds": "0",
  "x-codex-secondary-used-percent": "0",
  "x-codex-secondary-window-minutes": "0",
  "x-codex-turn-state": "opaque",
};

const CODEX_PLUS_CAPTURE = {
  "x-codex-plan-type": "plus",
  "x-codex-primary-used-percent": "37",
  "x-codex-primary-window-minutes": "300",
  "x-codex-primary-reset-at": "1790790000",
  "x-codex-secondary-used-percent": "61",
  "x-codex-secondary-window-minutes": "10080",
  "x-codex-secondary-reset-at": "1791200000",
  "x-codex-credits-has-credits": "False",
};

const window = (usedPercent: number, resetsAtSeconds: number) =>
  Option.some({ usedPercent, resetsAt: Option.some(new Date(resetsAtSeconds * 1000)) });

const anthropic = (headers: Record<string, string>, modelId = Option.none<string>()) =>
  readUsageSnapshot({
    provider: ModelProvider.AnthropicClaudeCode,
    headers: new Headers(headers),
    modelId,
  });

const codex = (headers: Record<string, string>) =>
  readUsageSnapshot({
    provider: ModelProvider.OpenAICodex,
    headers: new Headers(headers),
    modelId: Option.some("gpt-5.6-sol"),
  });

const FABLE = Option.some("claude-fable-5-1");

describe("Anthropic usage headers", () => {
  it("reads the Max capture as percentages with epoch-second resets", () => {
    expect(anthropic(ANTHROPIC_MAX_CAPTURE)).toStrictEqual(
      Option.some({
        session: window(51, 1_790_792_400),
        weekly: window(14, 1_791_288_000),
        scoped: [],
        usingExtraUsage: false,
        planType: Option.none(),
      }),
    );
  });

  it("marks extra usage when the plan is rejected but overage is allowed", () => {
    const snapshot = anthropic({
      ...ANTHROPIC_MAX_CAPTURE,
      "anthropic-ratelimit-unified-status": "rejected",
      "anthropic-ratelimit-unified-overage-status": "allowed",
    });

    expect(Option.map(snapshot, ({ usingExtraUsage }) => usingExtraUsage)).toStrictEqual(
      Option.some(true),
    );
  });

  it("returns nothing without rate limit headers", () => {
    expect(anthropic({ "content-type": "application/json" })).toStrictEqual(Option.none());
  });
});

describe("Anthropic model-scoped usage headers", () => {
  it("attributes the scoped weekly window of the Fable rejection to the Fable family", () => {
    expect(anthropic(ANTHROPIC_FABLE_REJECTION, FABLE)).toStrictEqual(
      Option.some({
        session: Option.some({ usedPercent: 36, resetsAt: Option.none() }),
        weekly: Option.some({ usedPercent: 88, resetsAt: Option.none() }),
        scoped: [
          {
            family: "fable",
            label: "Fable",
            usedPercent: 100,
            resetsAt: Option.some(new Date(1_790_964_000 * 1000)),
          },
        ],
        usingExtraUsage: false,
        planType: Option.none(),
      }),
    );
  });

  it("ignores scoped windows when the request model is unknown", () => {
    expect(Option.map(anthropic(ANTHROPIC_FABLE_REJECTION), ({ scoped }) => scoped)).toStrictEqual(
      Option.some([]),
    );
  });

  it("has no scoped windows on a Haiku response", () => {
    expect(
      Option.map(
        anthropic(ANTHROPIC_MAX_CAPTURE, Option.some("claude-haiku-4-5")),
        ({ scoped }) => scoped,
      ),
    ).toStrictEqual(Option.some([]));
  });

  it("keeps the highest scoped window when several codes are present", () => {
    const snapshot = anthropic(
      {
        ...ANTHROPIC_MAX_CAPTURE,
        "anthropic-ratelimit-unified-7d_oi-utilization": "0.4",
        "anthropic-ratelimit-unified-7d_oi-reset": "1790964000",
        "anthropic-ratelimit-unified-7d_xy-utilization": "0.9",
        "anthropic-ratelimit-unified-7d_xy-reset": "1791000000",
      },
      FABLE,
    );

    expect(Option.map(snapshot, ({ scoped }) => scoped)).toStrictEqual(
      Option.some([
        {
          family: "fable",
          label: "Fable",
          usedPercent: 90,
          resetsAt: Option.some(new Date(1_791_000_000 * 1000)),
        },
      ]),
    );
  });

  it("reports a snapshot that carries only a scoped window", () => {
    expect(
      anthropic(
        {
          "anthropic-ratelimit-unified-7d_oi-utilization": "0.5",
          "anthropic-ratelimit-unified-7d_oi-reset": "1790964000",
        },
        FABLE,
      ),
    ).toStrictEqual(
      Option.some({
        session: Option.none(),
        weekly: Option.none(),
        scoped: [
          {
            family: "fable",
            label: "Fable",
            usedPercent: 50,
            resetsAt: Option.some(new Date(1_790_964_000 * 1000)),
          },
        ],
        usingExtraUsage: false,
        planType: Option.none(),
      }),
    );
  });
});

describe("Codex usage headers", () => {
  it("reads the Pro capture as weekly only", () => {
    expect(codex(CODEX_PRO_CAPTURE)).toStrictEqual(
      Option.some({
        session: Option.none(),
        weekly: window(96, 1_791_068_737),
        scoped: [],
        usingExtraUsage: false,
        planType: Option.some("pro"),
      }),
    );
  });

  it("reads both windows on cheaper plans", () => {
    expect(codex(CODEX_PLUS_CAPTURE)).toStrictEqual(
      Option.some({
        session: window(37, 1_790_790_000),
        weekly: window(61, 1_791_200_000),
        scoped: [],
        usingExtraUsage: false,
        planType: Option.some("plus"),
      }),
    );
  });

  it("maps windows by length when the slots are swapped", () => {
    const snapshot = codex({
      "x-codex-plan-type": "plus",
      "x-codex-primary-used-percent": "61",
      "x-codex-primary-window-minutes": "10080",
      "x-codex-primary-reset-at": "1791200000",
      "x-codex-secondary-used-percent": "37",
      "x-codex-secondary-window-minutes": "300",
      "x-codex-secondary-reset-at": "1790790000",
      "x-codex-credits-has-credits": "False",
    });

    expect(snapshot).toStrictEqual(codex(CODEX_PLUS_CAPTURE));
  });

  it("marks extra usage when a window is spent and credits remain", () => {
    const snapshot = codex({ ...CODEX_PRO_CAPTURE, "x-codex-primary-used-percent": "100" });

    expect(Option.map(snapshot, ({ usingExtraUsage }) => usingExtraUsage)).toStrictEqual(
      Option.some(true),
    );
  });

  it("drops a window whose percent cannot be parsed", () => {
    const snapshot = codex({ ...CODEX_PLUS_CAPTURE, "x-codex-primary-used-percent": "lots" });

    expect(snapshot).toStrictEqual(
      Option.some({
        session: Option.none(),
        weekly: window(61, 1_791_200_000),
        scoped: [],
        usingExtraUsage: false,
        planType: Option.some("plus"),
      }),
    );
  });
});
