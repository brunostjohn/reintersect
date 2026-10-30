import { describe, expect, it } from "@effect/vitest";
import { Either, Option } from "effect";
import { STRUCTURE_STREAM_WINDOW } from "#chatImport/structure/constants";
import { parseStructuringCommand } from "#evals/structuring/args";
import {
  structuringCommandWithModel,
  structuringCommandWithoutModel,
} from "#evals/structuring/commands/cli";

const parsed = (command: string, paths: ReadonlyArray<string>) =>
  parseStructuringCommand(command, paths);

const messageOf = (command: string, paths: ReadonlyArray<string>) =>
  Either.match(parsed(command, paths), { onLeft: ({ message }) => message, onRight: () => "" });

describe("structuring eval arguments", () => {
  it("parses validate, the offline cascade run, tune-scorer and irc import", () => {
    expect(Either.getOrThrow(parsed("validate", []))).toEqual({ _tag: "validate" });
    expect(
      Either.getOrThrow(
        parsed("assign", ["run", "--corpus=fixtures", "--pipeline=cascade", "--offline"]),
      ),
    ).toMatchObject({
      _tag: "assignRun",
      options: {
        corpus: "fixtures",
        split: "test",
        pipeline: "cascade",
        offline: true,
        allowPaid: false,
        weights: Option.none(),
        out: Option.none(),
        scorerDirectory: "../../machine-learning/message-thingey-2000",
        parity: false,
      },
    });
    expect(
      Either.getOrThrow(parsed("assign", ["tune-scorer", "--corpus=irc", "--split=dev"])),
    ).toMatchObject({
      _tag: "tuneScorer",
      options: {
        corpus: "irc",
        split: "dev",
        maxEscalation: 0.4,
        closedLoop: false,
        trainFiles: 8,
        sweeps: 2,
      },
    });
    expect(
      Either.getOrThrow(
        parsed("assign", ["tune-scorer", "--closed-loop", "--train-files=6", "--sweeps=1"]),
      ),
    ).toMatchObject({ options: { closedLoop: true, trainFiles: 6, sweeps: 1 } });
    expect(Either.getOrThrow(parsed("irc", ["import", "--splits=test", "--force"]))).toEqual({
      _tag: "ircImport",
      options: { splits: ["test"], force: true },
    });
  });

  it("parses the frontier, cascade and both pipelines on every built corpus", () => {
    expect(
      Either.getOrThrow(
        parsed("assign", ["run", "--corpus=irc", "--pipeline=frontier", "--allow-paid"]),
      ),
    ).toMatchObject({
      options: { corpus: "irc", pipeline: "frontier", offline: false, allowPaid: true },
    });
    expect(
      Either.getOrThrow(parsed("assign", ["run", "--corpus=interleave", "--pipeline=both"])),
    ).toMatchObject({ options: { corpus: "interleave", pipeline: "both", allowPaid: false } });
    expect(Either.getOrThrow(parsed("assign", ["run"]))).toMatchObject({
      options: { corpus: "fixtures", pipeline: "cascade", offline: false },
    });
  });

  it("refuses --offline for the frontier, corpora that aren't built and unknown flags", () => {
    expect(messageOf("assign", ["run", "--pipeline=frontier", "--offline"])).toContain(
      "--offline only applies to the cascade",
    );
    expect(messageOf("assign", ["run", "--pipeline=rules"])).toContain("Invalid flags");
    expect(messageOf("assign", ["run", "--corpus=golden", "--offline"])).toContain("not built yet");
    expect(messageOf("assign", ["run", "--offline", "--runs=3"])).toContain("Invalid flags");
    expect(messageOf("irc", ["import", "--splits=holdout"])).toContain("--splits takes train");
    expect(messageOf("validate", ["extra"])).toContain("validate takes no arguments");
  });

  it("estimates a paid assign run without a model and only reaches the model with --allow-paid", () => {
    const withoutModel = (paths: ReadonlyArray<string>) =>
      Option.isSome<unknown>(structuringCommandWithoutModel("assign", paths));
    const withModel = (paths: ReadonlyArray<string>) =>
      Option.isSome<unknown>(structuringCommandWithModel("assign", paths));

    expect(withoutModel(["run", "--pipeline=frontier"])).toBe(true);
    expect(withModel(["run", "--pipeline=frontier"])).toBe(false);
    expect(withModel(["run", "--pipeline=frontier", "--allow-paid"])).toBe(true);
    expect(withoutModel(["run", "--pipeline=frontier", "--allow-paid"])).toBe(false);
    expect(withModel(["run", "--pipeline=both", "--offline", "--allow-paid"])).toBe(true);
    expect(withModel(["run", "--pipeline=cascade", "--allow-paid"])).toBe(true);
    expect(withoutModel(["run", "--pipeline=cascade", "--offline", "--allow-paid"])).toBe(true);
    expect(withModel(["run", "--pipeline=cascade", "--offline", "--allow-paid"])).toBe(false);
  });
});

describe("assign backfill arguments", () => {
  const backfill = ["run", "--pipeline=frontier", "--backfill-batch=25"];

  it("parses a backfill run on the Codex subscription by default and a compare", () => {
    expect(Either.getOrThrow(parsed("assign", backfill))).toMatchObject({
      _tag: "assignBackfill",
      options: {
        batch: 25,
        streamWindow: STRUCTURE_STREAM_WINDOW,
        route: { _tag: "Subscription", provider: "OpenAICodex", model: "gpt-6.1-sol" },
        dryRun: false,
        allowPaid: false,
        concurrency: 2,
      },
    });
    expect(
      Either.getOrThrow(
        parsed("assign", [
          ...backfill,
          "--route=subscription:AnthropicClaudeCode:claude-opus-5-5:medium",
        ]),
      ),
    ).toMatchObject({
      options: { route: { provider: "AnthropicClaudeCode", reasoning: "medium" } },
    });
    expect(Either.getOrThrow(parsed("assign", [...backfill, "--route=openrouter"]))).toMatchObject({
      options: { route: { _tag: "OpenRouter" }, concurrency: 4 },
    });
    expect(Either.getOrThrow(parsed("assign", ["compare", "--a=a.json", "--b=b.json"]))).toEqual({
      _tag: "assignCompare",
      options: { a: "a.json", b: "b.json" },
    });
  });

  it("refuses backfill flags outside a frontier backfill run and paid flags on a subscription", () => {
    expect(messageOf("assign", ["run", "--backfill-batch=10"])).toContain("--pipeline=frontier");
    expect(messageOf("assign", ["run", "--pipeline=frontier", "--route=openrouter"])).toContain(
      "need --backfill-batch",
    );
    expect(messageOf("assign", [...backfill, "--allow-paid"])).toContain("--route=openrouter");
    expect(
      messageOf("assign", [...backfill, "--route=subscription:OpenAICodex:gpt-6.1-sol:none"]),
    ).toContain("unknown reasoning effort");
    expect(messageOf("assign", [...backfill, "--backfill-batch=0"])).toContain("Invalid flags");
  });

  it("runs a subscription backfill and a paid OpenRouter one with a model, and dry runs without", () => {
    const withoutModel = (paths: ReadonlyArray<string>) =>
      Option.isSome<unknown>(structuringCommandWithoutModel("assign", paths));
    const withModel = (paths: ReadonlyArray<string>) =>
      Option.isSome<unknown>(structuringCommandWithModel("assign", paths));

    expect(withModel(backfill)).toBe(true);
    expect(withoutModel([...backfill, "--dry-run"])).toBe(true);
    expect(withModel([...backfill, "--dry-run"])).toBe(false);
    expect(withoutModel([...backfill, "--route=openrouter"])).toBe(true);
    expect(withModel([...backfill, "--route=openrouter", "--allow-paid"])).toBe(true);
    expect(withoutModel(["compare", "--a=a.json", "--b=b.json"])).toBe(true);
  });
});

describe("card task arguments", () => {
  it("parses status, settled, cards and relay runs, rules by default", () => {
    expect(Either.getOrThrow(parsed("status", ["run"]))).toEqual({
      _tag: "cardTaskRun",
      options: { task: "status", pipeline: "rules", allowPaid: false, out: Option.none() },
    });
    expect(
      Either.getOrThrow(parsed("cards", ["run", "--pipeline=frontier", "--allow-paid"])),
    ).toMatchObject({ options: { task: "cards", pipeline: "frontier", allowPaid: true } });
    expect(Either.getOrThrow(parsed("relay", ["run"]))).toEqual({
      _tag: "cardTaskRun",
      options: { task: "relay", pipeline: "rules", allowPaid: false, out: Option.none() },
    });
    expect(messageOf("settled", ["run", "--pipeline=cascade"])).toContain("Invalid flags");
  });

  it("estimates model mode without a model and only reaches the model layer with --allow-paid", () => {
    expect(Option.isSome<unknown>(structuringCommandWithoutModel("status", ["run"]))).toBe(true);
    expect(
      Option.isSome<unknown>(
        structuringCommandWithoutModel("settled", ["run", "--pipeline=frontier"]),
      ),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(
        structuringCommandWithModel("settled", ["run", "--pipeline=frontier"]),
      ),
    ).toBe(false);
    expect(
      Option.isSome<unknown>(
        structuringCommandWithModel("settled", ["run", "--pipeline=frontier", "--allow-paid"]),
      ),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(
        structuringCommandWithoutModel("settled", ["run", "--pipeline=frontier", "--allow-paid"]),
      ),
    ).toBe(false);
  });
});

describe("card task rescore arguments", () => {
  it("parses a settled or status rescore of one artifact", () => {
    expect(Either.getOrThrow(parsed("settled", ["rescore", "run.json"]))).toEqual({
      _tag: "cardTaskRescore",
      options: { task: "settled", path: "run.json" },
    });
    expect(Either.getOrThrow(parsed("status", ["rescore", "run.json"]))).toEqual({
      _tag: "cardTaskRescore",
      options: { task: "status", path: "run.json" },
    });
    expect(messageOf("settled", ["rescore"])).toContain("exactly one run.json path");
    expect(messageOf("settled", ["rescore", "a.json", "b.json"])).toContain(
      "exactly one run.json path",
    );
    expect(messageOf("cards", ["rescore", "run.json"])).toContain("Unknown structuring command");
  });

  it("rescores without a model and never reaches the model layer", () => {
    expect(
      Option.isSome<unknown>(structuringCommandWithoutModel("settled", ["rescore", "run.json"])),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(structuringCommandWithModel("status", ["rescore", "run.json"])),
    ).toBe(false);
  });
});

describe("structuring eval routing", () => {
  it("routes its own commands without a model and leaves the rest", () => {
    expect(Option.isSome<unknown>(structuringCommandWithoutModel("validate", []))).toBe(true);
    expect(Option.isSome<unknown>(structuringCommandWithoutModel("assign", ["run"]))).toBe(true);
    expect(Option.isSome<unknown>(structuringCommandWithoutModel("irc", ["import"]))).toBe(true);
    expect(Option.isSome<unknown>(structuringCommandWithoutModel("grouping", ["run"]))).toBe(false);
  });
});

describe("promise eval arguments", () => {
  it("parses dry-run, a run of either set and a rescore of one artifact", () => {
    expect(Either.getOrThrow(parsed("promise", ["dry-run"]))).toEqual({ _tag: "promiseDryRun" });
    expect(Either.getOrThrow(parsed("promise", ["run", "--set=heldout"]))).toEqual({
      _tag: "promiseRun",
      options: { set: "heldout", door: "cue", allowPaid: false, out: Option.none() },
    });
    expect(
      Either.getOrThrow(
        parsed("promise", [
          "run",
          "--set=tuning",
          "--door=production",
          "--allow-paid",
          "--out=tmp/promise",
        ]),
      ),
    ).toEqual({
      _tag: "promiseRun",
      options: {
        set: "tuning",
        door: "production",
        allowPaid: true,
        out: Option.some("tmp/promise"),
      },
    });
    expect(
      Either.getOrThrow(
        parsed("promise", ["rescore", "--artifact=run.json", "--min-confidence=0.8"]),
      ),
    ).toEqual({
      _tag: "promiseRescore",
      options: { artifact: "run.json", minConfidence: Option.some(0.8) },
    });
    expect(Either.getOrThrow(parsed("promise", ["rescore", "--artifact=run.json"]))).toEqual({
      _tag: "promiseRescore",
      options: { artifact: "run.json", minConfidence: Option.none() },
    });
  });

  it("refuses a missing or unknown set, a missing artifact, a cut-off outside 0 to 1 and stray arguments", () => {
    expect(messageOf("promise", ["run"])).toContain("Invalid flags");
    expect(messageOf("promise", ["run", "--set=blind"])).toContain("Invalid flags");
    expect(messageOf("promise", ["run", "--set=tuning", "--pipeline=frontier"])).toContain(
      "Invalid flags",
    );
    expect(messageOf("promise", ["rescore"])).toContain("Invalid flags");
    expect(
      messageOf("promise", ["rescore", "--artifact=run.json", "--min-confidence=1.5"]),
    ).toContain("Invalid flags");
    expect(messageOf("promise", ["rescore", "run.json"])).toContain("Unexpected argument run.json");
    expect(messageOf("promise", ["dry-run", "--set=tuning"])).toContain(
      "promise dry-run takes no arguments",
    );
    expect(messageOf("promise", ["tune"])).toContain('Unknown promise command "tune"');
    expect(messageOf("promise", [])).toContain(
      "promise dry-run | promise run --set=tuning|heldout",
    );
  });

  it("estimates a run without a model and only reaches the model layer with --allow-paid", () => {
    const withoutModel = (paths: ReadonlyArray<string>) =>
      Option.isSome<unknown>(structuringCommandWithoutModel("promise", paths));
    const withModel = (paths: ReadonlyArray<string>) =>
      Option.isSome<unknown>(structuringCommandWithModel("promise", paths));

    expect(withoutModel(["dry-run"])).toBe(true);
    expect(withModel(["dry-run"])).toBe(false);
    expect(withoutModel(["run", "--set=heldout"])).toBe(true);
    expect(withModel(["run", "--set=heldout"])).toBe(false);
    expect(withModel(["run", "--set=heldout", "--allow-paid"])).toBe(true);
    expect(withoutModel(["run", "--set=heldout", "--allow-paid"])).toBe(false);
    expect(withoutModel(["rescore", "--artifact=run.json"])).toBe(true);
    expect(withModel(["rescore", "--artifact=run.json", "--min-confidence=0.8"])).toBe(false);
  });
});

describe("proactive lane eval arguments", () => {
  it("parses dry-run, run and the no-call grid or rescore of each suite", () => {
    expect(Either.getOrThrow(parsed("ambient", ["dry-run"]))).toEqual({
      _tag: "laneDryRun",
      suite: "ambient",
    });
    expect(
      Either.getOrThrow(parsed("overlap", ["run", "--allow-paid", "--out=tmp/overlap"])),
    ).toEqual({
      _tag: "laneRun",
      suite: "overlap",
      options: { allowPaid: true, out: Option.some("tmp/overlap") },
    });
    expect(Either.getOrThrow(parsed("ambient", ["run"]))).toEqual({
      _tag: "laneRun",
      suite: "ambient",
      options: { allowPaid: false, out: Option.none() },
    });
    expect(Either.getOrThrow(parsed("ambient", ["grid", "--artifact=run.json"]))).toEqual({
      _tag: "laneRescore",
      suite: "ambient",
      options: { artifact: "run.json" },
    });
    expect(Either.getOrThrow(parsed("overlap", ["rescore", "--artifact=run.json"]))).toEqual({
      _tag: "laneRescore",
      suite: "overlap",
      options: { artifact: "run.json" },
    });
  });

  it("refuses the other suite's no-call command, stray arguments and unknown flags", () => {
    expect(messageOf("ambient", ["rescore", "--artifact=run.json"])).toContain(
      'Unknown ambient command "rescore --artifact=run.json"',
    );
    expect(messageOf("overlap", ["grid", "--artifact=run.json"])).toContain(
      "Unknown overlap command",
    );
    expect(messageOf("overlap", ["dry-run", "--allow-paid"])).toContain(
      "overlap dry-run takes no arguments",
    );
    expect(messageOf("ambient", ["run", "--level=low"])).toContain("Invalid flags");
    expect(messageOf("overlap", ["rescore"])).toContain("Invalid flags");
  });

  it.each(["ambient", "overlap"])("%s makes no paid call without --allow-paid", (suite) => {
    const withoutModel = (paths: ReadonlyArray<string>) =>
      Option.isSome<unknown>(structuringCommandWithoutModel(suite, paths));
    const withModel = (paths: ReadonlyArray<string>) =>
      Option.isSome<unknown>(structuringCommandWithModel(suite, paths));

    expect(withoutModel(["dry-run"])).toBe(true);
    expect(withModel(["dry-run"])).toBe(false);
    expect(withoutModel(["run"])).toBe(true);
    expect(withModel(["run"])).toBe(false);
    expect(withModel(["run", "--allow-paid"])).toBe(true);
    expect(withoutModel(["run", "--allow-paid"])).toBe(false);
  });

  it("grids and rescores stored answers without a model", () => {
    expect(
      Option.isSome<unknown>(
        structuringCommandWithoutModel("ambient", ["grid", "--artifact=run.json"]),
      ),
    ).toBe(true);
    expect(
      Option.isSome<unknown>(
        structuringCommandWithModel("overlap", ["rescore", "--artifact=run.json"]),
      ),
    ).toBe(false);
  });
});
