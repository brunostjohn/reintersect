import { describe, expect, it } from "@effect/vitest";
import { Either, Option } from "effect";
import { parseGroupingCommand } from "#evals/slack/grouping/args";

const runOptions = (paths: ReadonlyArray<string>) =>
  Either.getOrThrowWith(parseGroupingCommand(["run", ...paths]), (error) => error);

const errorOf = (paths: ReadonlyArray<string>) =>
  Either.match(parseGroupingCommand(paths), {
    onLeft: (error) => error.message,
    onRight: () => "parsed",
  });

describe("parseGroupingCommand", () => {
  it("defaults to the online run over three sizes and three seeds", () => {
    expect(runOptions([])).toEqual({
      _tag: "run",
      options: {
        sizes: [120, 400, 905],
        seeds: [1, 2, 3],
        reveal: "sample",
        sweepPages: Option.none(),
        probeBudget: Option.none(),
        probe: false,
        offline: false,
        namingModel: Option.none(),
        namingProviderOrder: Option.none(),
        namingReasoningEffort: Option.none(),
        escalation: Option.none(),
        escalationModel: Option.none(),
        escalationProviderOrder: Option.none(),
        escalationReasoningEffort: Option.none(),
        embeddingModel: Option.none(),
        embeddings: true,
        stubs: { naming: false, escalation: false },
        judge: false,
        out: Option.none(),
      },
    });
  });

  it("reads space separated and inline values alike", () => {
    const spaced = runOptions(["--sizes", "120,2000", "--seeds", "4,5", "--probe"]);
    const inline = runOptions(["--sizes=120,2000", "--seeds=4,5", "--probe"]);

    expect(spaced).toEqual(inline);
    expect(spaced.options).toMatchObject({ sizes: [120, 2000], seeds: [4, 5], probe: true });
  });

  it("reads the sweep budget for the sample reveal and rejects it elsewhere", () => {
    expect(runOptions(["--sweep-pages", "10", "--probe-budget=0"]).options).toMatchObject({
      reveal: "sample",
      sweepPages: Option.some(10),
      probeBudget: Option.some(0),
    });
    expect(runOptions(["--probe-budget", "40"]).options).toMatchObject({
      sweepPages: Option.none(),
      probeBudget: Option.some(40),
    });
    expect(runOptions(["--reveal", "none"]).options).toMatchObject({
      reveal: "none",
      sweepPages: Option.none(),
      probeBudget: Option.none(),
    });
    expect(errorOf(["run", "--reveal", "export", "--sweep-pages", "5"])).toContain(
      "--sweep-pages only applies to --reveal sample, not --reveal export",
    );
    expect(errorOf(["run", "--sweep-pages", "-1"])).not.toBe("parsed");
    expect(errorOf(["run", "--probe-budget", "1.5"])).not.toBe("parsed");
  });

  it("reads model choices and turns embeddings off with none", () => {
    const { options } = runOptions([
      "--naming-model",
      "openai/gpt-5.6-luna",
      "--escalation=jev",
      "--escalation-model",
      "google/gemini-3.5-flash-lite",
      "--embedding-model",
      "none",
      "--reveal",
      "export",
      "--out",
      "run.json",
    ]);

    expect(options).toMatchObject({
      namingModel: Option.some("openai/gpt-5.6-luna"),
      escalation: Option.some("jev"),
      escalationModel: Option.some("google/gemini-3.5-flash-lite"),
      embeddingModel: Option.none(),
      embeddings: false,
      reveal: "export",
      out: Option.some("run.json"),
    });
    expect(runOptions(["--embedding-model=voyageai/voyage-4"]).options).toMatchObject({
      embeddingModel: Option.some("voyageai/voyage-4"),
      embeddings: true,
    });
  });

  it("reads per stage provider routing, reasoning and the name judge", () => {
    const { options } = runOptions([
      "--naming-model",
      "openai/gpt-oss-120b",
      "--naming-provider",
      "cerebras",
      "--naming-reasoning=low",
      "--escalation-provider",
      "cerebras, groq",
      "--escalation-reasoning",
      "none",
      "--judge",
    ]);

    expect(options).toMatchObject({
      namingProviderOrder: Option.some(["cerebras"]),
      namingReasoningEffort: Option.some("low"),
      escalationProviderOrder: Option.some(["cerebras", "groq"]),
      escalationReasoningEffort: Option.some("none"),
      judge: true,
    });
    expect(errorOf(["run", "--naming-reasoning", "extreme"])).not.toBe("parsed");
    expect(errorOf(["run", "--escalation-provider", ","])).not.toBe("parsed");
    expect(errorOf(["run", "--naming-provider"])).toContain("--naming-provider needs a value");
  });

  it("keeps offline runs free of embeddings, model flags and the judge", () => {
    expect(runOptions(["--offline"]).options).toMatchObject({
      offline: true,
      embeddings: false,
      stubs: { naming: true, escalation: true },
    });
    expect(errorOf(["run", "--offline", "--naming-model", "x"])).toContain(
      "--offline makes no model calls; drop --naming-model",
    );
    expect(
      errorOf(["run", "--offline", "--naming-provider", "cerebras", "--escalation-reasoning=low"]),
    ).toContain("drop --naming-provider, --escalation-reasoning");
    expect(errorOf(["run", "--offline", "--judge"])).toContain("drop --judge");
  });

  it("stubs single stages and rejects routing flags for a stubbed stage", () => {
    expect(runOptions(["--stub-naming"]).options).toMatchObject({
      offline: false,
      embeddings: true,
      stubs: { naming: true, escalation: false },
    });
    expect(
      runOptions(["--stub-escalation", "--embedding-model", "none", "--naming-model", "x"]).options,
    ).toMatchObject({
      embeddings: false,
      namingModel: Option.some("x"),
      stubs: { naming: false, escalation: true },
    });
    expect(errorOf(["run", "--offline", "--stub-naming"])).toContain(
      "--offline already stubs every stage; drop --stub-naming",
    );
    expect(errorOf(["run", "--stub-naming", "--naming-provider", "cerebras"])).toContain(
      "--stub-naming skips --naming-provider",
    );
    expect(errorOf(["run", "--stub-escalation", "--escalation=llm"])).toContain(
      "--stub-escalation skips --escalation",
    );
  });

  it("rejects unknown sizes, values, flags and stray arguments", () => {
    expect(errorOf(["run", "--sizes", "300"])).not.toBe("parsed");
    expect(errorOf(["run", "--seeds", "one"])).not.toBe("parsed");
    expect(errorOf(["run", "--reveal", "probeOnly"])).not.toBe("parsed");
    expect(errorOf(["run", "--escalation", "gpt"])).not.toBe("parsed");
    expect(errorOf(["run", "--fast"])).not.toBe("parsed");
    expect(errorOf(["run", "--sizes"])).toContain("--sizes needs a value");
    expect(errorOf(["run", "--sizes", "--probe"])).toContain("--sizes needs a value");
    expect(errorOf(["run", "fixtures"])).toContain('Unexpected argument "fixtures"');
  });

  it("parses compare with exactly two artifacts", () => {
    expect(parseGroupingCommand(["compare", "a.json", "b.json"])).toEqual(
      Either.right({ _tag: "compare", options: { baseline: "a.json", candidate: "b.json" } }),
    );
    expect(errorOf(["compare", "a.json"])).toContain("exactly two artifact paths");
    expect(errorOf(["compare", "a.json", "b.json", "c.json"])).toContain(
      "exactly two artifact paths",
    );
    expect(errorOf(["compare", "a.json", "--probe"])).toContain("takes no flags");
    expect(errorOf(["score"])).toContain('Unknown grouping command "score"');
  });
});
