import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { slackCommandWithModel, slackCommandWithoutModel } from "#evals/slack/commands/cli";

describe("slack eval CLI routing", () => {
  it("keeps validation and scoring model free", () => {
    expect(Option.isSome<unknown>(slackCommandWithoutModel("validate", ["fixtures"]))).toBe(true);
    expect(
      Option.isSome<unknown>(slackCommandWithoutModel("score", ["run.json", "fixtures"])),
    ).toBe(true);
    expect(Option.isSome<unknown>(slackCommandWithModel("validate", ["fixtures"]))).toBe(false);
    expect(Option.isSome<unknown>(slackCommandWithModel("score", ["run.json", "fixtures"]))).toBe(
      false,
    );
  });

  it("requires every positional argument", () => {
    expect(Option.isSome<unknown>(slackCommandWithoutModel("validate", []))).toBe(false);
    expect(Option.isSome<unknown>(slackCommandWithoutModel("score", ["run.json"]))).toBe(false);
    expect(Option.isSome<unknown>(slackCommandWithModel("run", []))).toBe(false);
    expect(Option.isSome<unknown>(slackCommandWithModel("run", ["--runs=2"]))).toBe(false);
  });

  it("keeps runs model backed with a bounded run count", () => {
    expect(Option.isSome<unknown>(slackCommandWithoutModel("run", ["fixtures"]))).toBe(false);
    expect(Option.isSome<unknown>(slackCommandWithModel("run", ["fixtures"]))).toBe(true);
    expect(Option.isSome<unknown>(slackCommandWithModel("run", ["fixtures", "--runs=3"]))).toBe(
      true,
    );
    expect(
      Option.isSome<unknown>(slackCommandWithModel("run", ["--out=run.json", "fixtures"])),
    ).toBe(true);
    expect(Option.isSome<unknown>(slackCommandWithModel("run", ["fixtures", "--runs=0"]))).toBe(
      false,
    );
    expect(Option.isSome<unknown>(slackCommandWithModel("run", ["fixtures", "--runs=21"]))).toBe(
      false,
    );
    expect(Option.isSome<unknown>(slackCommandWithModel("run", ["fixtures", "--runs=two"]))).toBe(
      false,
    );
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
