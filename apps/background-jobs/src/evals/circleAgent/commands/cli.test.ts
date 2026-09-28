import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  circleAgentCommandWithoutModel,
  circleAgentCommandWithSubscription,
} from "#evals/circleAgent/commands/cli";

const SHA = "0123456789abcdef0123456789abcdef01234567";

const OUT = "--out=../../.claude/experiments/circle-agent/run.json";

const run = (paths: ReadonlyArray<string>) =>
  Option.isSome<unknown>(circleAgentCommandWithSubscription("run", paths));

describe("circle agent eval CLI routing", () => {
  it("keeps validate model free and needs a directory", () => {
    expect(Option.isSome<unknown>(circleAgentCommandWithoutModel("validate", ["fixtures"]))).toBe(
      true,
    );
    expect(Option.isNone<unknown>(circleAgentCommandWithoutModel("validate", []))).toBe(true);
    expect(
      Option.isNone<unknown>(circleAgentCommandWithSubscription("validate", ["fixtures"])),
    ).toBe(true);
  });

  it("routes run to the subscription resolver only", () => {
    expect(run(["fixtures", OUT])).toBe(true);
    expect(Option.isNone<unknown>(circleAgentCommandWithoutModel("run", ["fixtures", OUT]))).toBe(
      true,
    );
  });

  it("demands a directory and an artifact path", () => {
    expect(run(["fixtures"])).toBe(false);
    expect(run([OUT])).toBe(false);
  });

  it("accepts 1 to 5 runs", () => {
    expect(run(["fixtures", OUT, "--runs=1"])).toBe(true);
    expect(run(["fixtures", OUT, "--runs=5"])).toBe(true);
    expect(run(["fixtures", OUT, "--runs=0"])).toBe(false);
    expect(run(["fixtures", OUT, "--runs=6"])).toBe(false);
    expect(run(["fixtures", OUT, "--runs=2.5"])).toBe(false);
  });

  it("accepts only a known provider and a full revision", () => {
    expect(run(["fixtures", OUT, "--provider=OpenAICodex"])).toBe(true);
    expect(run(["fixtures", OUT, "--provider=AnthropicClaudeCode"])).toBe(true);
    expect(run(["fixtures", OUT, "--provider=OpenRouter"])).toBe(false);
    expect(run(["fixtures", OUT, `--revision=${SHA}`])).toBe(true);
    expect(run(["fixtures", OUT, "--revision=abc1234"])).toBe(false);
  });
});
