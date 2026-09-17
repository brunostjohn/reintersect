import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { memoryBenchCommandWithoutModel } from "#evals/memory/commands/benchCommands";
import {
  memoryCommandWithBenchmark,
  memoryCommandWithModel,
  memoryCommandWithoutModel,
} from "#evals/memory/commands/cli";

const dataDir = ["--out=.claude/experiments/memory-benchmarks"];

const benchRun = (paths: ReadonlyArray<string>) =>
  Option.isSome<unknown>(memoryCommandWithBenchmark("bench-run", [...paths]));

const RUN_PATHS = ["locomo", "benchmark-data", "--out=bench-out", "--tier=standard"];

describe("memory benchmark CLI routing", () => {
  it("resolves bench-fetch for every benchmark name", () => {
    expect(
      Option.isSome(memoryBenchCommandWithoutModel("bench-fetch", ["locomo", ...dataDir])),
    ).toBe(true);
    expect(
      Option.isSome(memoryBenchCommandWithoutModel("bench-fetch", ["locomo-plus", ...dataDir])),
    ).toBe(true);
    expect(
      Option.isSome(memoryBenchCommandWithoutModel("bench-fetch", ["workplace", ...dataDir])),
    ).toBe(true);
  });

  it("requires a known benchmark and a destination", () => {
    expect(Option.isSome(memoryBenchCommandWithoutModel("bench-fetch", dataDir))).toBe(false);
    expect(
      Option.isSome(memoryBenchCommandWithoutModel("bench-fetch", ["memorybench", ...dataDir])),
    ).toBe(false);
    expect(Option.isSome(memoryBenchCommandWithoutModel("bench-fetch", ["locomo"]))).toBe(false);
    expect(Option.isSome(memoryBenchCommandWithoutModel("bench-fetch", ["locomo", "--out="]))).toBe(
      false,
    );
  });

  it("resolves bench-run only in the benchmark class, with a destination and a tier", () => {
    expect(benchRun(RUN_PATHS)).toBe(true);
    expect(benchRun(["locomo", "benchmark-data", "--out=bench-out"])).toBe(false);
    expect(benchRun(["locomo", "--out=bench-out", "--tier=standard"])).toBe(false);
    expect(benchRun(["memorybench", "benchmark-data", "--out=bench-out", "--tier=standard"])).toBe(
      false,
    );
    expect(benchRun(["locomo", "benchmark-data", "--out=", "--tier=standard"])).toBe(false);
    expect(benchRun(["locomo", "benchmark-data", "--out=bench-out", "--tier=huge"])).toBe(false);
    expect(Option.isSome<unknown>(memoryCommandWithoutModel("bench-run", RUN_PATHS))).toBe(false);
    expect(Option.isSome<unknown>(memoryCommandWithModel("bench-run", RUN_PATHS))).toBe(false);
    expect(Option.isSome<unknown>(memoryCommandWithBenchmark("bench-fetch", RUN_PATHS))).toBe(
      false,
    );
  });

  it("accepts both route spellings and rejects a malformed one", () => {
    expect(benchRun([...RUN_PATHS, "--route=openrouter:openai/gpt-5.6-luna:low"])).toBe(true);
    expect(
      benchRun([...RUN_PATHS, "--route=subscription:AnthropicClaudeCode:claude-opus-5:low"]),
    ).toBe(true);
    expect(benchRun([...RUN_PATHS, "--route=openrouter:openai/gpt-5.6-luna"])).toBe(false);
    expect(benchRun([...RUN_PATHS, "--route=subscription:Wrong:claude-opus-5:low"])).toBe(false);
    expect(benchRun([...RUN_PATHS, "--route=openrouter:openai/gpt-5.6-luna:sideways"])).toBe(false);
    expect(benchRun([...RUN_PATHS, "--route=whatever"])).toBe(false);
  });

  it("requires a positive limit and a positive cap when either is given", () => {
    expect(benchRun([...RUN_PATHS, "--limit=5", "--cap=25"])).toBe(true);
    expect(benchRun([...RUN_PATHS, "--limit=0"])).toBe(false);
    expect(benchRun([...RUN_PATHS, "--limit=two"])).toBe(false);
    expect(benchRun([...RUN_PATHS, "--cap=-1"])).toBe(false);
  });

  it("takes a concurrency between one and sixteen", () => {
    expect(benchRun([...RUN_PATHS, "--concurrency=1"])).toBe(true);
    expect(benchRun([...RUN_PATHS, "--concurrency=16"])).toBe(true);
    expect(benchRun([...RUN_PATHS, "--concurrency=0"])).toBe(false);
    expect(benchRun([...RUN_PATHS, "--concurrency=17"])).toBe(false);
    expect(benchRun([...RUN_PATHS, "--concurrency=four"])).toBe(false);
  });

  it("keeps bench-gate model free and requires an artifact directory", () => {
    expect(Option.isSome<unknown>(memoryCommandWithoutModel("bench-gate", ["bench-out"]))).toBe(
      true,
    );
    expect(
      Option.isSome<unknown>(memoryCommandWithoutModel("bench-gate", ["bench-out", "--cases=3"])),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(memoryCommandWithoutModel("bench-gate", ["bench-out", "--cases=0"])),
    ).toBe(false);
    expect(Option.isSome<unknown>(memoryCommandWithoutModel("bench-gate", []))).toBe(false);
    expect(Option.isSome<unknown>(memoryCommandWithModel("bench-gate", ["bench-out"]))).toBe(false);
    expect(Option.isSome<unknown>(memoryCommandWithBenchmark("bench-gate", ["bench-out"]))).toBe(
      false,
    );
  });

  it("keeps bench-report model free and requires an artifact directory", () => {
    expect(Option.isSome<unknown>(memoryCommandWithoutModel("bench-report", ["bench-out"]))).toBe(
      true,
    );
    expect(
      Option.isSome<unknown>(
        memoryCommandWithoutModel("bench-report", ["bench-out", "--benchmark=workplace"]),
      ),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(
        memoryCommandWithoutModel("bench-report", ["bench-out", "--benchmark=memorybench"]),
      ),
    ).toBe(false);
    expect(Option.isSome<unknown>(memoryCommandWithoutModel("bench-report", []))).toBe(false);
    expect(Option.isSome<unknown>(memoryCommandWithModel("bench-report", ["bench-out"]))).toBe(
      false,
    );
    expect(Option.isSome<unknown>(memoryCommandWithBenchmark("bench-report", ["bench-out"]))).toBe(
      false,
    );
  });

  it("keeps bench-fetch in the model-free class of the memory domain", () => {
    expect(
      Option.isSome<unknown>(memoryCommandWithoutModel("bench-fetch", ["locomo", ...dataDir])),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(memoryCommandWithModel("bench-fetch", ["locomo", ...dataDir])),
    ).toBe(false);
    expect(Option.isSome(memoryBenchCommandWithoutModel("validate", ["fixtures"]))).toBe(false);
  });
});
