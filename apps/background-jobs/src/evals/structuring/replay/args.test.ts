import { describe, expect, it } from "@effect/vitest";
import { Either, Option } from "effect";
import { parseStructuringCommand } from "#evals/structuring/args";
import {
  structuringCommandWithModel,
  structuringCommandWithoutModel,
} from "#evals/structuring/commands/cli";

const messageOf = (paths: ReadonlyArray<string>) =>
  Either.match(parseStructuringCommand("replay", paths), {
    onLeft: ({ message }) => message,
    onRight: () => "",
  });

describe("structuring replay arguments", () => {
  it("parses a replay of either card task with its inputs and labels", () => {
    expect(
      Either.getOrThrow(
        parseStructuringCommand("replay", [
          "settled",
          "--inputs=rows.jsonl",
          "--labels=labels.jsonl",
          "--allow-paid",
          "--out=tmp/replay",
        ]),
      ),
    ).toEqual({
      _tag: "cardReplay",
      options: {
        task: "settled",
        inputs: "rows.jsonl",
        labels: "labels.jsonl",
        allowPaid: true,
        out: Option.some("tmp/replay"),
        concurrency: 4,
        answers: Option.none(),
      },
    });
    expect(
      Either.getOrThrow(
        parseStructuringCommand("replay", ["status", "--inputs=a.jsonl", "--labels=b.jsonl"]),
      ),
    ).toMatchObject({ options: { task: "status", allowPaid: false, out: Option.none() } });
    expect(
      Either.getOrThrow(
        parseStructuringCommand("replay", [
          "settled",
          "--inputs=a.jsonl",
          "--labels=b.jsonl",
          "--concurrency=1",
          "--answers=tmp/rows.jsonl",
        ]),
      ),
    ).toMatchObject({ options: { concurrency: 1, answers: Option.some("tmp/rows.jsonl") } });
  });

  it("refuses another task, missing files, unknown flags and stray arguments", () => {
    expect(messageOf(["title", "--inputs=a", "--labels=b"])).toContain("settled or status");
    expect(messageOf(["settled", "--inputs=a"])).toContain("Invalid flags");
    expect(messageOf(["settled", "--inputs=a", "--labels=b", "--runs=3"])).toContain(
      "Invalid flags",
    );
    expect(messageOf(["settled", "--inputs=a", "--labels=b", "--concurrency=0"])).toContain(
      "Invalid flags",
    );
    expect(messageOf(["settled", "rows.jsonl", "--inputs=a", "--labels=b"])).toContain(
      "Unexpected argument rows.jsonl",
    );
  });

  it("estimates without a model and reaches the model layer only with --allow-paid", () => {
    const paths = ["settled", "--inputs=a.jsonl", "--labels=b.jsonl"];

    expect(Option.isSome<unknown>(structuringCommandWithoutModel("replay", paths))).toBe(true);
    expect(Option.isSome<unknown>(structuringCommandWithModel("replay", paths))).toBe(false);
    expect(
      Option.isSome<unknown>(structuringCommandWithModel("replay", [...paths, "--allow-paid"])),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(structuringCommandWithoutModel("replay", [...paths, "--allow-paid"])),
    ).toBe(false);
  });
});
