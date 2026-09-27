import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  documentsCommandWithModel,
  documentsCommandWithoutModel,
} from "#evals/documents/commands/cli";

const matchesWithoutModel = (command: string, paths: ReadonlyArray<string>) =>
  Option.isSome<unknown>(documentsCommandWithoutModel(command, paths));

const matchesWithModel = (command: string, paths: ReadonlyArray<string>) =>
  Option.isSome<unknown>(documentsCommandWithModel(command, paths));

describe("documents eval CLI routing", () => {
  it("keeps validation, candidates and compare model free", () => {
    expect(matchesWithoutModel("validate", ["fixtures"])).toBe(true);
    expect(matchesWithoutModel("candidates", ["--catalog=catalog.json"])).toBe(true);
    expect(matchesWithoutModel("candidates", ["--catalog=catalog.json", "--limit=10"])).toBe(true);
    expect(matchesWithoutModel("compare", ["a.json", "b.json", "--catalog=catalog.json"])).toBe(
      true,
    );
    expect(matchesWithModel("validate", ["fixtures"])).toBe(false);
    expect(matchesWithModel("compare", ["a.json", "--out=table.json"])).toBe(false);
    expect(matchesWithModel("candidates", ["--catalog=catalog.json"])).toBe(false);
  });

  it("rejects model-free commands with missing arguments", () => {
    expect(matchesWithoutModel("validate", [])).toBe(false);
    expect(matchesWithoutModel("candidates", [])).toBe(false);
    expect(matchesWithoutModel("candidates", ["--catalog=catalog.json", "--limit=0"])).toBe(false);
    expect(matchesWithoutModel("compare", ["--catalog=catalog.json"])).toBe(false);
  });

  it("keeps run and judge model backed", () => {
    expect(
      matchesWithModel("run", ["fixtures", "--model=google/gemini-3.5-flash-lite", "--out=r.json"]),
    ).toBe(true);
    expect(
      matchesWithModel("run", ["fixtures", "--model=m", "--out=r.json", "--reasoning=minimal"]),
    ).toBe(true);
    expect(matchesWithModel("judge", ["r.json", "--judge=openai/gpt-5.6", "--out=j.json"])).toBe(
      true,
    );
    expect(matchesWithoutModel("run", ["fixtures", "--model=m", "--out=r.json"])).toBe(false);
    expect(matchesWithoutModel("judge", ["r.json", "--judge=m", "--out=j.json"])).toBe(false);
  });

  it("rejects model-backed commands with missing or invalid arguments", () => {
    expect(matchesWithModel("run", ["fixtures", "--out=r.json"])).toBe(false);
    expect(matchesWithModel("run", ["fixtures", "--model=m"])).toBe(false);
    expect(matchesWithModel("run", ["--model=m", "--out=r.json"])).toBe(false);
    expect(
      matchesWithModel("run", ["fixtures", "--model=m", "--out=r.json", "--reasoning=extreme"]),
    ).toBe(false);
    expect(matchesWithModel("judge", ["r.json", "--out=j.json"])).toBe(false);
    expect(matchesWithModel("judge", ["r.json", "--model=m", "--out=j.json"])).toBe(false);
  });
});
