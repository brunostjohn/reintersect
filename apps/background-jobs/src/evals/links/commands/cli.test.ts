import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { linksCommandWithModel, linksCommandWithoutModel } from "#evals/links/commands/cli";
import { memoryCommandWithModel, memoryCommandWithoutModel } from "#evals/memory/commands/cli";

const SHA = "0123456789abcdef0123456789abcdef01234567";

describe("links eval CLI routing", () => {
  it("keeps validation and both replays model free", () => {
    expect(Option.isSome<unknown>(linksCommandWithoutModel("validate", ["fixtures"]))).toBe(true);
    expect(Option.isSome<unknown>(linksCommandWithoutModel("unfurl-replay", ["unfurl"]))).toBe(
      true,
    );
    expect(
      Option.isSome<unknown>(linksCommandWithoutModel("state-lines-replay", ["fixtures"])),
    ).toBe(true);
  });

  it("returns none when a required directory is missing", () => {
    expect(Option.isNone<unknown>(linksCommandWithoutModel("validate", []))).toBe(true);
    expect(Option.isNone<unknown>(linksCommandWithoutModel("unfurl-replay", []))).toBe(true);
  });

  it("falls back to the committed state line fixtures without a directory", () => {
    expect(Option.isSome<unknown>(linksCommandWithoutModel("state-lines-replay", []))).toBe(true);
  });

  it("collides with the memory domain on validate without the domain prefix", () => {
    expect(Option.isSome<unknown>(linksCommandWithoutModel("validate", ["fixtures"]))).toBe(true);
    expect(Option.isSome<unknown>(memoryCommandWithoutModel("validate", ["fixtures"]))).toBe(true);
  });

  it("routes the four context runs to the model resolver and nothing else", () => {
    const out = "--out=../../.claude/experiments/links/context.json";

    for (const [command, paths] of [
      ["context-corpus", ["context", out]],
      ["context-corpus-graded", ["context", out]],
      ["context-corpus-runs", ["context", "3", out]],
      ["record-baseline", ["context", SHA, out]],
    ] as const) {
      expect(Option.isSome<unknown>(linksCommandWithModel(command, paths))).toBe(true);
      expect(Option.isNone<unknown>(linksCommandWithoutModel(command, paths))).toBe(true);
    }
  });

  it("keeps context-replay model free", () => {
    expect(
      Option.isSome<unknown>(linksCommandWithoutModel("context-replay", ["run.json", "context"])),
    ).toBe(true);
    expect(
      Option.isNone<unknown>(linksCommandWithModel("context-replay", ["run.json", "context"])),
    ).toBe(true);
    expect(Option.isNone<unknown>(linksCommandWithoutModel("context-replay", ["run.json"]))).toBe(
      true,
    );
  });

  it("demands an artifact path for every model-backed run", () => {
    expect(Option.isNone<unknown>(linksCommandWithModel("context-corpus", ["context"]))).toBe(true);
    expect(Option.isNone<unknown>(linksCommandWithModel("record-baseline", ["context", SHA]))).toBe(
      true,
    );
  });

  it("demands a full 40-character sha for record-baseline and --revision", () => {
    const out = "--out=run.json";

    expect(
      Option.isNone<unknown>(linksCommandWithModel("record-baseline", ["context", "abc1234", out])),
    ).toBe(true);
    expect(
      Option.isNone<unknown>(linksCommandWithModel("record-baseline", ["context", `${SHA}0`, out])),
    ).toBe(true);
    expect(
      Option.isNone<unknown>(
        linksCommandWithModel("context-corpus", ["context", out, "--revision=abc1234"]),
      ),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(
        linksCommandWithModel("context-corpus", ["context", out, `--revision=${SHA}`]),
      ),
    ).toBe(true);
  });

  it("enforces a run count between 1 and 5", () => {
    const runs = (count: string) =>
      linksCommandWithModel("context-corpus-runs", ["context", count, "--out=run.json"]);

    expect(Option.isSome<unknown>(runs("1"))).toBe(true);
    expect(Option.isSome<unknown>(runs("5"))).toBe(true);
    expect(Option.isNone<unknown>(runs("0"))).toBe(true);
    expect(Option.isNone<unknown>(runs("6"))).toBe(true);
    expect(Option.isNone<unknown>(runs("2.5"))).toBe(true);
    expect(
      Option.isNone<unknown>(
        linksCommandWithModel("context-corpus-runs", ["context", "--out=run.json"]),
      ),
    ).toBe(true);
  });

  it("collides with the memory domain on record-baseline without the domain prefix", () => {
    expect(
      Option.isSome<unknown>(memoryCommandWithModel("record-baseline", ["context", SHA])),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(
        linksCommandWithModel("record-baseline", ["context", SHA, "--out=run.json"]),
      ),
    ).toBe(true);
  });
});
