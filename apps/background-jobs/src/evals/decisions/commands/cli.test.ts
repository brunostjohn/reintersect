import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  decisionsCommandWithModel,
  decisionsCommandWithoutModel,
} from "#evals/decisions/commands/cli";

describe("decisions eval CLI routing", () => {
  it("requires production provenance inputs when rendering", () => {
    expect(
      Option.isSome<unknown>(
        decisionsCommandWithoutModel("render", ["extraction.json", "composition.json"]),
      ),
    ).toBe(false);
    expect(
      Option.isSome<unknown>(
        decisionsCommandWithoutModel("render", [
          "conversation.json",
          "extraction.json",
          "composition.json",
        ]),
      ),
    ).toBe(true);
  });

  it("keeps replay and rescoring model-free", () => {
    expect(
      Option.isSome<unknown>(
        decisionsCommandWithoutModel("replay", ["saved-run.json", "fixtures"]),
      ),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(
        decisionsCommandWithoutModel("rescore-graph", [
          "saved-run.json",
          "saved-rejudge.json",
          "fixtures",
        ]),
      ),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(
        decisionsCommandWithoutModel("rescore-compose", ["saved-run.json", "fixtures"]),
      ),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(decisionsCommandWithModel("replay", ["saved-run.json", "fixtures"])),
    ).toBe(false);
    expect(
      Option.isSome<unknown>(
        decisionsCommandWithModel("rescore-compose", ["saved-run.json", "fixtures"]),
      ),
    ).toBe(false);
    expect(
      Option.isSome<unknown>(
        decisionsCommandWithModel("rescore-graph", [
          "saved-run.json",
          "saved-rejudge.json",
          "fixtures",
        ]),
      ),
    ).toBe(false);
  });

  it("keeps named profiles model-backed and ad hoc runs available", () => {
    expect(
      Option.isSome<unknown>(
        decisionsCommandWithoutModel("extract-corpus-profile", ["fixtures", "smoke"]),
      ),
    ).toBe(false);
    expect(
      Option.isSome<unknown>(
        decisionsCommandWithModel("extract-corpus-profile", ["fixtures", "smoke"], {
          onlyFlagPresent: false,
        }),
      ),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(decisionsCommandWithModel("extract-corpus-runs", ["fixtures", "1"])),
    ).toBe(true);
  });
});
