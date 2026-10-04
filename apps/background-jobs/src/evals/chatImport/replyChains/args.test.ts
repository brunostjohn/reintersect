import { describe, expect, it } from "@effect/vitest";
import { Either, Option } from "effect";
import { parseReplyChainsCommand } from "#evals/chatImport/replyChains/args";
import {
  replyChainsCommandWithModel,
  replyChainsCommandWithoutModel,
} from "#evals/chatImport/replyChains/cli";

describe("parseReplyChainsCommand", () => {
  it("reads run flags with defaults", () => {
    expect(
      parseReplyChainsCommand(["run", "--conversation-min=0.7", "--model=jev-1.13.0"]),
    ).toEqual(
      Either.right({
        _tag: "run",
        flags: {
          conversationMin: 0.7,
          smallTalkMax: null,
          substanceMin: null,
          runs: 3,
          seed: 1,
          model: "jev-1.13.0",
          offline: false,
          out: null,
        },
      }),
    );
  });

  it("rejects model flags offline, unknown flags and out of range thresholds", () => {
    expect(Either.isLeft(parseReplyChainsCommand(["run", "--offline", "--model=jev"]))).toBe(true);
    expect(Either.isLeft(parseReplyChainsCommand(["run", "--sizes=120"]))).toBe(true);
    expect(Either.isLeft(parseReplyChainsCommand(["run", "--small-talk-max=2"]))).toBe(true);
    expect(Either.isLeft(parseReplyChainsCommand(["compare", "only-one.json"]))).toBe(true);
  });

  it("reads rescore and compare", () => {
    expect(parseReplyChainsCommand(["rescore", "run.json", "--substance-min=0.5"])).toEqual(
      Either.right({
        _tag: "rescore",
        path: "run.json",
        flags: { conversationMin: null, smallTalkMax: null, substanceMin: 0.5 },
      }),
    );
    expect(parseReplyChainsCommand(["compare", "a.json", "b.json"])).toEqual(
      Either.right({ _tag: "compare", baseline: "a.json", candidate: "b.json" }),
    );
  });
});

describe("reply-chains command routing", () => {
  it("routes offline runs, rescore and compare to the model-free class only", () => {
    const routes = (paths: ReadonlyArray<string>) => [
      Option.isSome<unknown>(replyChainsCommandWithoutModel("reply-chains", paths)),
      Option.isSome<unknown>(replyChainsCommandWithModel("reply-chains", paths)),
    ];

    expect(routes(["run", "--offline"])).toEqual([true, false]);
    expect(routes(["rescore", "run.json"])).toEqual([true, false]);
    expect(routes(["compare", "a.json", "b.json"])).toEqual([true, false]);
    expect(routes(["run"])).toEqual([false, true]);
    expect(routes(["run", "--bogus"])).toEqual([true, false]);
    expect(Option.isNone<unknown>(replyChainsCommandWithoutModel("matching", ["run"]))).toBe(true);
  });
});
