import { describe, expect, it } from "@effect/vitest";
import { Either, Option } from "effect";
import { parseMatchingCommand } from "#evals/chatImport/memberMatching/args";

const parsed = (paths: ReadonlyArray<string>) =>
  Either.getOrThrowWith(parseMatchingCommand(paths), (error) => error);

const errorOf = (paths: ReadonlyArray<string>) =>
  Either.match(parseMatchingCommand(paths), {
    onLeft: (error) => error.message,
    onRight: () => "parsed",
  });

describe("parseMatchingCommand", () => {
  it("defaults to three online runs with the configured classifier", () => {
    expect(parsed(["run"])).toEqual({
      _tag: "run",
      options: {
        offline: false,
        classifier: Option.none(),
        model: Option.none(),
        reasoning: Option.none(),
        jevModel: Option.none(),
        runs: 3,
        seed: 1,
        split: "dev",
        categories: [],
        out: Option.none(),
      },
    });
  });

  it("reads classifier, model and category flags in both spellings", () => {
    expect(
      parsed([
        "run",
        "--classifier",
        "jev",
        "--model=openai/gpt-5.6-luna",
        "--reasoning",
        "minimal",
        "--runs",
        "5",
        "--seed=7",
        "--split",
        "held-out",
        "--categories",
        "zalgo,impostor,zalgo",
        "--out",
        "run.json",
      ]),
    ).toEqual({
      _tag: "run",
      options: {
        offline: false,
        classifier: Option.some("jev"),
        model: Option.some("openai/gpt-5.6-luna"),
        reasoning: Option.some("minimal"),
        jevModel: Option.none(),
        runs: 5,
        seed: 7,
        split: "held-out",
        categories: ["zalgo", "impostor"],
        out: Option.some("run.json"),
      },
    });
  });

  it("runs offline once and rejects model flags", () => {
    expect(parsed(["run", "--offline"])).toMatchObject({
      _tag: "run",
      options: { offline: true, runs: 1 },
    });
    expect(errorOf(["run", "--offline", "--classifier", "jev"])).toContain(
      "--offline makes no model calls",
    );
    expect(errorOf(["run", "--offline", "--runs", "3"])).toContain("drop --runs");
  });

  it("rejects unknown categories, run counts and stray arguments", () => {
    expect(errorOf(["run", "--categories", "sparkles"])).toContain("Invalid matching run flags");
    expect(errorOf(["run", "--runs", "9"])).toContain("Invalid matching run flags");
    expect(errorOf(["run", "fixtures"])).toContain('Unexpected argument "fixtures"');
    expect(errorOf(["run", "--model"])).toContain("--model needs a value");
  });

  it("parses rescore with guards, floor and a partner run", () => {
    expect(parsed(["rescore", "llm.json"])).toEqual({
      _tag: "rescore",
      options: {
        artifact: "llm.json",
        floor: "high",
        guards: true,
        partner: Option.none(),
        partnerMinSame: 0,
      },
    });
    expect(
      parsed([
        "rescore",
        "llm.json",
        "--floor",
        "medium",
        "--guards=off",
        "--with",
        "jev.json",
        "--with-min-same",
        "0.7",
      ]),
    ).toEqual({
      _tag: "rescore",
      options: {
        artifact: "llm.json",
        floor: "medium",
        guards: false,
        partner: Option.some("jev.json"),
        partnerMinSame: 0.7,
      },
    });
    expect(errorOf(["rescore", "--floor", "high"])).toContain("artifact path first");
    expect(errorOf(["rescore", "llm.json", "--with-min-same", "0.5"])).toContain(
      "--with-min-same needs --with",
    );
    expect(errorOf(["rescore", "llm.json", "--guards", "maybe"])).toContain(
      "Invalid matching rescore flags",
    );
  });

  it("parses validate and compare", () => {
    expect(parsed(["validate"])).toEqual({ _tag: "validate" });
    expect(parsed(["compare", "a.json", "b.json"])).toEqual({
      _tag: "compare",
      options: { baseline: "a.json", candidate: "b.json" },
    });
    expect(errorOf(["compare", "a.json"])).toContain("exactly two artifact paths");
    expect(errorOf(["validate", "extra"])).toContain("validate takes no arguments");
    expect(errorOf(["score"])).toContain('Unknown matching command "score"');
  });
});
