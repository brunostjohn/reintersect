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

  it("keeps the production export model free and requires an output directory and a workspace", () => {
    const out = "--out=../../.claude/experiments/x";

    expect(
      Option.isSome<unknown>(
        memoryCommandWithoutModel("production-export", [out, "--workspace=Reintersect"]),
      ),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(
        memoryCommandWithoutModel("production-export", [out, "--workspace=Reintersect, Acme"]),
      ),
    ).toBe(true);
    expect(Option.isSome<unknown>(memoryCommandWithoutModel("production-export", [out]))).toBe(
      false,
    );
    expect(
      Option.isSome<unknown>(
        memoryCommandWithoutModel("production-export", [out, "--workspace=,"]),
      ),
    ).toBe(false);
    expect(
      Option.isSome<unknown>(memoryCommandWithoutModel("production-export", ["--workspace=Acme"])),
    ).toBe(false);
    expect(
      Option.isSome<unknown>(
        memoryCommandWithModel("production-export", ["--out=corpus", "--workspace=Acme"]),
      ),
    ).toBe(false);
  });

  it("keeps production extraction model backed and requires a model and a cap", () => {
    const base = ["corpus", "--out=run", "--model=openai/gpt-6-luna"];

    expect(
      Option.isSome<unknown>(memoryCommandWithModel("production-extract", [...base, "--cap=5"])),
    ).toBe(true);
    expect(Option.isSome<unknown>(memoryCommandWithModel("production-extract", base))).toBe(false);
    expect(
      Option.isSome<unknown>(
        memoryCommandWithModel("production-extract", [...base, "--cap=5", "--reasoning=loud"]),
      ),
    ).toBe(false);
    expect(
      Option.isSome<unknown>(memoryCommandWithoutModel("production-extract", [...base, "--cap=5"])),
    ).toBe(false);
  });

  it("routes the gate and the comparison as model backed with their required paths and caps", () => {
    const gate = ["corpus", "--labels=terra", "--out=gate"];
    const priced = [...gate, "--cap=1", "--usd-per-million-input=0.5"];
    const compare = ["corpus", "terra", "luna", "--out=cmp"];

    expect(Option.isSome<unknown>(memoryCommandWithModel("production-gate", priced))).toBe(true);
    expect(Option.isSome<unknown>(memoryCommandWithModel("production-gate", gate))).toBe(false);
    expect(
      Option.isSome<unknown>(memoryCommandWithModel("production-gate", [...gate, "--cap=1"])),
    ).toBe(false);
    expect(
      Option.isSome<unknown>(
        memoryCommandWithModel("production-gate", ["corpus", "--out=gate", "--cap=1"]),
      ),
    ).toBe(false);
    expect(
      Option.isSome<unknown>(memoryCommandWithModel("production-compare", [...compare, "--cap=2"])),
    ).toBe(true);
    expect(Option.isSome<unknown>(memoryCommandWithModel("production-compare", compare))).toBe(
      false,
    );
    expect(
      Option.isSome<unknown>(
        memoryCommandWithModel("production-compare", ["corpus", "terra", "--out=cmp", "--cap=2"]),
      ),
    ).toBe(false);
  });
});
