import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { memoryCommandWithModel, memoryCommandWithoutModel } from "#evals/memory/commands/cli";

describe("memory eval CLI routing", () => {
  it("keeps validation, replay and rescoring model free", () => {
    expect(Option.isSome<unknown>(memoryCommandWithoutModel("validate", ["fixtures"]))).toBe(true);
    expect(
      Option.isSome<unknown>(memoryCommandWithoutModel("replay", ["run.json", "fixtures"])),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(
        memoryCommandWithoutModel("rescore", ["run.json", "judge.json", "fixtures"]),
      ),
    ).toBe(true);
    expect(Option.isSome<unknown>(memoryCommandWithModel("validate", ["fixtures"]))).toBe(false);
  });

  it("keeps corpus runs model backed and requires a run count", () => {
    expect(
      Option.isSome<unknown>(memoryCommandWithModel("extract-corpus-runs", ["fixtures", "3"])),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(memoryCommandWithModel("extract-corpus-runs", ["fixtures"])),
    ).toBe(false);
  });
});
