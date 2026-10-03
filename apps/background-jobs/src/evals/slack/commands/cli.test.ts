import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { slackCommandWithModel, slackCommandWithoutModel } from "#evals/slack/commands/cli";

describe("slack eval CLI routing", () => {
  it("runs the offline grouping eval without the model layer", () => {
    expect(Option.isSome<unknown>(slackCommandWithoutModel("grouping", ["run", "--offline"]))).toBe(
      true,
    );
    expect(Option.isSome<unknown>(slackCommandWithModel("grouping", ["run", "--offline"]))).toBe(
      false,
    );
  });

  it("runs the online grouping eval with the model layer", () => {
    const paths = ["run", "--sizes", "120", "--naming-model", "openai/gpt-5.6-luna"];

    expect(Option.isSome<unknown>(slackCommandWithModel("grouping", paths))).toBe(true);
    expect(Option.isSome<unknown>(slackCommandWithoutModel("grouping", paths))).toBe(false);
  });

  it("keeps compare model free", () => {
    const paths = ["compare", "a.json", "b.json"];

    expect(Option.isSome<unknown>(slackCommandWithoutModel("grouping", paths))).toBe(true);
    expect(Option.isSome<unknown>(slackCommandWithModel("grouping", paths))).toBe(false);
  });

  it("reports invalid grouping arguments from exactly one class", () => {
    const paths = ["run", "--sizes", "300"];

    expect(Option.isSome<unknown>(slackCommandWithoutModel("grouping", paths))).toBe(true);
    expect(Option.isSome<unknown>(slackCommandWithModel("grouping", paths))).toBe(false);
    expect(Option.isSome<unknown>(slackCommandWithoutModel("grouping", []))).toBe(true);
  });

  it("no longer routes the monolithic proposal commands", () => {
    expect(Option.isSome<unknown>(slackCommandWithoutModel("validate", ["fixtures"]))).toBe(false);
    expect(
      Option.isSome<unknown>(slackCommandWithoutModel("score", ["run.json", "fixtures"])),
    ).toBe(false);
    expect(Option.isSome<unknown>(slackCommandWithModel("run", ["fixtures"]))).toBe(false);
  });

  it("routes the title commands by model boundary", () => {
    expect(Option.isSome<unknown>(slackCommandWithoutModel("titles-validate", ["fixtures"]))).toBe(
      true,
    );
    expect(
      Option.isSome<unknown>(slackCommandWithoutModel("titles-score", ["run.json", "fixtures"])),
    ).toBe(true);
    expect(Option.isSome<unknown>(slackCommandWithoutModel("titles-score", ["run.json"]))).toBe(
      false,
    );
    expect(Option.isSome<unknown>(slackCommandWithoutModel("titles-run", ["fixtures"]))).toBe(
      false,
    );
    expect(Option.isSome<unknown>(slackCommandWithModel("titles-run", ["fixtures"]))).toBe(true);
    expect(
      Option.isSome<unknown>(
        slackCommandWithModel("titles-run", ["fixtures", "--model=google/gemini-3.5-flash-lite"]),
      ),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(slackCommandWithModel("titles-run", ["fixtures", "--runs=21"])),
    ).toBe(false);
    expect(Option.isSome<unknown>(slackCommandWithModel("titles-validate", ["fixtures"]))).toBe(
      false,
    );
  });

  it("ignores commands owned by other domains", () => {
    expect(Option.isSome<unknown>(slackCommandWithoutModel("replay", ["run.json", "x"]))).toBe(
      false,
    );
    expect(Option.isSome<unknown>(slackCommandWithModel("extract", ["fixtures"]))).toBe(false);
  });
});
