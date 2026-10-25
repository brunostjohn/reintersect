import { describe, expect, it } from "@effect/vitest";
import { Either, Option } from "effect";
import { parseMemoSummaryCommand } from "#evals/voice/memoSummary/args";
import { DEFAULT_VOICE_MEMO_MODEL } from "#voiceMemos/constants";
import { voiceCommandWithModel, voiceCommandWithoutModel } from "./commands.ts";

const FIXTURES = "src/evals/voice/memoSummary/fixtures";

const withoutModel = (paths: ReadonlyArray<string>) =>
  Option.isSome<unknown>(voiceCommandWithoutModel("memo-summary", [...paths]));

const withModel = (paths: ReadonlyArray<string>) =>
  Option.isSome<unknown>(voiceCommandWithModel("memo-summary", [...paths]));

describe("voice eval CLI routing", () => {
  it("keeps validation model free", () => {
    expect(withoutModel(["validate", FIXTURES])).toBe(true);
    expect(withModel(["validate", FIXTURES])).toBe(false);
  });

  it("estimates a run without --allow-paid and never calls a model", () => {
    expect(withoutModel(["run", FIXTURES])).toBe(true);
    expect(withModel(["run", FIXTURES])).toBe(false);
    expect(withoutModel(["run", FIXTURES, "--runs=3", "--judge"])).toBe(true);
    expect(withModel(["run", FIXTURES, "--runs=3", "--judge"])).toBe(false);
  });

  it("routes a paid run to the model class only", () => {
    expect(withModel(["run", FIXTURES, "--allow-paid"])).toBe(true);
    expect(withoutModel(["run", FIXTURES, "--allow-paid"])).toBe(false);
    expect(
      withModel([
        "run",
        FIXTURES,
        "--runs=5",
        "--model=openai/gpt-5.6-terra",
        "--out=report.json",
        "--judge",
        "--allow-paid",
      ]),
    ).toBe(true);
  });

  it("keeps rescoring a stored report model free", () => {
    expect(withoutModel(["rescore", "report.json"])).toBe(true);
    expect(withModel(["rescore", "report.json"])).toBe(false);
    expect(withoutModel(["rescore", "report.json", "--out=rescored.json"])).toBe(true);
    expect(withModel(["rescore", "report.json", "--out=rescored.json"])).toBe(false);
  });

  it("reports malformed arguments from the model-free class", () => {
    for (const paths of [
      ["run"],
      ["run", FIXTURES, "other"],
      ["run", FIXTURES, "--runs=0", "--allow-paid"],
      ["run", FIXTURES, "--runs=6"],
      ["run", FIXTURES, "--model=gpt"],
      ["run", FIXTURES, "--unknown=1"],
      ["validate"],
      ["validate", FIXTURES, "--runs=2"],
      ["replay", FIXTURES],
      ["rescore"],
      ["rescore", "report.json", "other.json"],
      ["rescore", "report.json", "--runs=2"],
      ["rescore", "report.json", "--allow-paid"],
    ]) {
      expect(withoutModel(paths)).toBe(true);
      expect(withModel(paths)).toBe(false);
    }
  });

  it("ignores commands from other domains", () => {
    expect(Option.isSome<unknown>(voiceCommandWithoutModel("validate", [FIXTURES]))).toBe(false);
    expect(Option.isSome<unknown>(voiceCommandWithModel("live", [FIXTURES]))).toBe(false);
  });
});

describe("parseMemoSummaryCommand", () => {
  it("defaults to one run of the production memo model with no judge", () => {
    expect(parseMemoSummaryCommand(["run", FIXTURES])).toStrictEqual(
      Either.right({
        _tag: "memoSummaryRun",
        options: {
          directory: FIXTURES,
          runs: 1,
          model: DEFAULT_VOICE_MEMO_MODEL,
          out: Option.none(),
          judge: false,
          allowPaid: false,
        },
      }),
    );
  });

  it("reads every run flag", () => {
    expect(
      parseMemoSummaryCommand([
        "run",
        FIXTURES,
        "--runs=4",
        "--model=openai/gpt-5.6-terra",
        "--out=report.json",
        "--judge",
        "--allow-paid",
      ]),
    ).toStrictEqual(
      Either.right({
        _tag: "memoSummaryRun",
        options: {
          directory: FIXTURES,
          runs: 4,
          model: "openai/gpt-5.6-terra",
          out: Option.some("report.json"),
          judge: true,
          allowPaid: true,
        },
      }),
    );
  });

  it("reads a rescore of a stored report with an optional output path", () => {
    expect(parseMemoSummaryCommand(["rescore", "report.json"])).toStrictEqual(
      Either.right({
        _tag: "memoSummaryRescore",
        options: { report: "report.json", out: Option.none() },
      }),
    );
    expect(
      parseMemoSummaryCommand(["rescore", "report.json", "--out=rescored.json"]),
    ).toStrictEqual(
      Either.right({
        _tag: "memoSummaryRescore",
        options: { report: "report.json", out: Option.some("rescored.json") },
      }),
    );
  });
});
