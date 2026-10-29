import { describe, expect, it } from "@effect/vitest";
import { Either, Option } from "effect";
import { parseStoriesCommand, StoriesCommand } from "#evals/stories/commands/args";
import { storiesCommandWithoutModel } from "#evals/stories/commands/cli";
import {
  CAP_REQUIRED_MESSAGE,
  OPENROUTER_ONLY_FLAGS_MESSAGE,
  parseInteractiveSuite,
  parseLeaksSuite,
  parseSnapshotSuite,
  parseThemesSuite,
  parseWriteSuite,
  StoriesSuiteCommand,
} from "#evals/stories/commands/suiteArgs";
import { StoryRouteChoice } from "#evals/stories/routes/types";
import { storySubscriptionCommand } from "#evals/stories/suites";

const matchesWithoutModel = (command: string, paths: ReadonlyArray<string>) =>
  Option.isSome<unknown>(storiesCommandWithoutModel(command, paths));

const matchesSubscription = (command: string, paths: ReadonlyArray<string>) =>
  Option.isSome<unknown>(storySubscriptionCommand(command, paths));

const parsed = (command: string, paths: ReadonlyArray<string>) =>
  Option.getOrThrow(parseStoriesCommand(command, paths));

const themesRun = (paths: ReadonlyArray<string>) =>
  Option.getOrThrow(parseThemesSuite(["run", ...paths]));

const leftMessage = <A>(result: Either.Either<A, string>) =>
  Option.getOrElse(Either.getLeft(result), () => "");

const SUBSCRIPTION = StoryRouteChoice.Subscription({ provider: Option.none() });

describe("stories eval CLI routing", () => {
  it("keeps validate, estimate and the leaks lens model free", () => {
    expect(matchesWithoutModel("validate", [])).toBe(true);
    expect(matchesWithoutModel("estimate", ["themes"])).toBe(true);
    expect(matchesWithoutModel("leaks", ["lens"])).toBe(true);
  });

  it("lists the local logins through the subscription class only", () => {
    expect(matchesWithoutModel("models", ["--catalog=catalog.json"])).toBe(false);
    expect(matchesSubscription("models", ["--catalog=catalog.json"])).toBe(true);
    expect(matchesSubscription("models", [])).toBe(true);
  });

  it("leaves other leaks commands and model-backed suite runs to the subscription class", () => {
    expect(matchesWithoutModel("leaks", ["run"])).toBe(false);
    expect(matchesWithoutModel("themes", ["run"])).toBe(false);
    expect(matchesWithoutModel("write", ["run"])).toBe(false);
    expect(matchesWithoutModel("write", ["calibrate"])).toBe(false);
    expect(matchesSubscription("themes", ["run"])).toBe(true);
    expect(matchesSubscription("write", ["run", "--provider=OpenAICodex"])).toBe(true);
    expect(matchesSubscription("write", ["calibrate"])).toBe(true);
    expect(matchesSubscription("leaks", ["lens"])).toBe(false);
    expect(matchesSubscription("leaks", ["run"])).toBe(true);
  });

  it("parses leaks run onto the subscription route and leaves the lens to the free class", () => {
    expect(Either.getOrThrow(Option.getOrThrow(parseLeaksSuite(["run", "--seeds=2"])))).toEqual(
      StoriesSuiteCommand.LeaksRun({
        seeds: [2],
        runs: 1,
        model: Option.none(),
        route: SUBSCRIPTION,
        concurrency: 2,
        catalogPath: Option.none(),
      }),
    );
    expect(Option.isNone(parseLeaksSuite(["lens"]))).toBe(true);
    expect(Either.isLeft(Option.getOrThrow(parseLeaksSuite(["run", "--cap=1"])))).toBe(true);
  });

  it("routes the longitudinal, interactive and snapshot model commands to the suites only", () => {
    for (const [command, paths] of [
      ["longitudinal", ["run"]],
      ["interactive", ["run", "--provider=AnthropicClaudeCode"]],
      ["interactive", ["calibrate"]],
      ["snapshot", ["label", "--name=snap"]],
      ["snapshot", ["run", "--name=snap", "--provider=OpenRouter", "--cap=1", "--allow-paid"]],
    ] as const) {
      expect(matchesWithoutModel(command, paths)).toBe(false);
      expect(matchesSubscription(command, paths)).toBe(true);
    }
  });

  it("parses the snapshot and interactive suites onto the subscription route by default", () => {
    expect(
      Either.getOrThrow(
        Option.getOrThrow(parseSnapshotSuite(["label", "--name=snap", "--concurrency=3"])),
      ),
    ).toEqual(
      StoriesSuiteCommand.SnapshotLabel({
        name: "snap",
        route: SUBSCRIPTION,
        concurrency: 3,
        catalogPath: Option.none(),
      }),
    );
    expect(
      Either.getOrThrow(Option.getOrThrow(parseSnapshotSuite(["run", "--name=snap"]))),
    ).toEqual(
      StoriesSuiteCommand.SnapshotRun({
        name: "snap",
        route: SUBSCRIPTION,
        catalogPath: Option.none(),
      }),
    );
    expect(Either.isLeft(Option.getOrThrow(parseSnapshotSuite(["run"])))).toBe(true);
    expect(
      Either.isLeft(
        Option.getOrThrow(parseSnapshotSuite(["run", "--name=snap", "--concurrency=2"])),
      ),
    ).toBe(true);
    expect(Option.isNone(parseSnapshotSuite(["plant", "--name=snap"]))).toBe(true);
    expect(Either.getOrThrow(Option.getOrThrow(parseInteractiveSuite(["calibrate"])))).toEqual(
      StoriesSuiteCommand.InteractiveCalibrate({
        route: SUBSCRIPTION,
        concurrency: 2,
        catalogPath: Option.none(),
      }),
    );
    expect(Option.isNone(parseInteractiveSuite(["dry-run"]))).toBe(true);
  });

  it("keeps dry runs and compare model free and never claims them twice", () => {
    for (const [command, paths] of [
      ["themes", ["dry-run"]],
      ["write", ["dry-run", "--seeds=2"]],
      ["longitudinal", ["dry-run"]],
      ["interactive", ["dry-run"]],
      ["snapshot", ["plant", "--name=snap"]],
      ["compare", ["a.json", "b.json"]],
    ] as const) {
      expect(matchesWithoutModel(command, paths)).toBe(true);
      expect(matchesSubscription(command, paths)).toBe(false);
    }
  });

  it("parses the dry runs and compare", () => {
    expect(Either.getOrThrow(parsed("themes", ["dry-run", "--seeds=2"]))).toEqual(
      StoriesCommand.DryRun({ suite: "themes", seeds: [2] }),
    );
    expect(Either.getOrThrow(parsed("longitudinal", ["dry-run"]))).toEqual(
      StoriesCommand.DryRun({ suite: "longitudinal", seeds: [1, 2, 3] }),
    );
    expect(Either.getOrThrow(parsed("interactive", ["dry-run", "--seeds=4"]))).toEqual(
      StoriesCommand.DryRun({ suite: "interactive", seeds: [4] }),
    );
    expect(Either.getOrThrow(parsed("snapshot", ["plant", "--name=reintersect-2026"]))).toEqual(
      StoriesCommand.SnapshotPlant({ name: "reintersect-2026" }),
    );
    expect(Either.isLeft(parsed("snapshot", ["plant"]))).toBe(true);
    expect(Either.isLeft(parsed("snapshot", ["plant", "--name=../escape"]))).toBe(true);
    expect(Either.getOrThrow(parsed("compare", ["a.json", "b.json"]))).toEqual(
      StoriesCommand.Compare({ paths: ["a.json", "b.json"] }),
    );
    expect(Either.isLeft(parsed("compare", []))).toBe(true);
    expect(Either.isLeft(parsed("themes", ["dry-run", "--allow-paid"]))).toBe(true);
  });

  it("parses seeds, runs, the provider, the concurrency and the catalogue", () => {
    expect(Either.getOrThrow(parsed("validate", ["--seeds=4,5"]))).toEqual(
      StoriesCommand.Validate({ seeds: [4, 5] }),
    );
    expect(Either.getOrThrow(parsed("leaks", ["lens"]))).toEqual(
      StoriesCommand.LeaksLens({ seeds: [1, 2, 3] }),
    );
    expect(
      Either.getOrThrow(parsed("estimate", ["write", "--runs=3", "--seeds=2", "--catalog=c.json"])),
    ).toEqual(
      StoriesCommand.Estimate({
        suite: "write",
        seeds: [2],
        runs: 3,
        provider: Option.none(),
        concurrency: 2,
        catalogPath: Option.some("c.json"),
      }),
    );
    expect(
      Either.getOrThrow(parsed("estimate", ["themes", "--provider=OpenRouter", "--concurrency=4"])),
    ).toEqual(
      StoriesCommand.Estimate({
        suite: "themes",
        seeds: [1, 2, 3],
        runs: 1,
        provider: Option.some("OpenRouter"),
        concurrency: 4,
        catalogPath: Option.none(),
      }),
    );
  });

  it("rejects bad arguments instead of guessing", () => {
    expect(Either.isLeft(parsed("estimate", []))).toBe(true);
    expect(Either.isLeft(parsed("estimate", ["everything"]))).toBe(true);
    expect(Either.isLeft(parsed("estimate", ["themes", "--runs=0"]))).toBe(true);
    expect(Either.isLeft(parsed("estimate", ["themes", "--concurrency=5"]))).toBe(true);
    expect(Either.isLeft(parsed("estimate", ["themes", "--provider=Gemini"]))).toBe(true);
    expect(Either.isLeft(parsed("validate", ["--seeds=one"]))).toBe(true);
    expect(Either.isLeft(parsed("validate", ["--allow-paid"]))).toBe(true);
    expect(Either.isLeft(parsed("validate", ["extra"]))).toBe(true);
    expect(Either.isLeft(parsed("leaks", ["lens", "extra"]))).toBe(true);
  });
});

describe("stories suite route selection", () => {
  it("defaults to the subscription route with concurrency 2 and no paid flags", () => {
    expect(Either.getOrThrow(themesRun(["--runs=2"]))).toEqual(
      StoriesSuiteCommand.ThemesRun({
        seeds: [1, 2, 3],
        runs: 2,
        model: Option.none(),
        route: SUBSCRIPTION,
        concurrency: 2,
        catalogPath: Option.none(),
      }),
    );
  });

  it("pins an explicit subscription provider and takes any candidate the login may list", () => {
    expect(
      Either.getOrThrow(themesRun(["--provider=OpenAICodex", "--model=gpt-6.1-sol"])),
    ).toMatchObject({
      model: Option.some("gpt-6.1-sol"),
      route: StoryRouteChoice.Subscription({ provider: Option.some("OpenAICodex") }),
    });
    expect(Either.getOrThrow(themesRun(["--model=claude-sonnet-5-5"]))).toMatchObject({
      model: Option.some("claude-sonnet-5-5"),
      route: SUBSCRIPTION,
    });
  });

  it("takes OpenRouter only with an explicit provider and a cap", () => {
    expect(leftMessage(themesRun(["--provider=OpenRouter"]))).toBe(CAP_REQUIRED_MESSAGE);
    expect(leftMessage(themesRun(["--provider=OpenRouter", "--allow-paid"]))).toBe(
      CAP_REQUIRED_MESSAGE,
    );
    expect(
      Either.getOrThrow(
        themesRun([
          "--provider=OpenRouter",
          "--cap=5",
          "--allow-paid",
          "--model=anthropic/claude-opus-5.5",
        ]),
      ),
    ).toMatchObject({
      model: Option.some("anthropic/claude-opus-5.5"),
      route: StoryRouteChoice.OpenRouter({ capUsd: 5, allowPaid: true }),
    });
    expect(Either.getOrThrow(themesRun(["--provider=OpenRouter", "--cap=0.5"]))).toMatchObject({
      route: StoryRouteChoice.OpenRouter({ capUsd: 0.5, allowPaid: false }),
    });
  });

  it("rejects paid flags off OpenRouter, a bad cap and models outside the OpenRouter bake-off", () => {
    expect(leftMessage(themesRun(["--cap=5"]))).toBe(OPENROUTER_ONLY_FLAGS_MESSAGE);
    expect(leftMessage(themesRun(["--allow-paid"]))).toBe(OPENROUTER_ONLY_FLAGS_MESSAGE);
    expect(Either.isLeft(themesRun(["--provider=OpenRouter", "--cap=0"]))).toBe(true);
    expect(Either.isLeft(themesRun(["--provider=OpenRouter", "--cap=lots"]))).toBe(true);
    expect(
      Either.isLeft(themesRun(["--provider=OpenRouter", "--cap=5", "--model=openai/gpt-4o"])),
    ).toBe(true);
    expect(Either.isLeft(themesRun(["--concurrency=0"]))).toBe(true);
    expect(Either.isLeft(themesRun(["--provider=Gemini"]))).toBe(true);
  });

  it("parses the calibrations onto the same routes", () => {
    expect(Either.getOrThrow(Option.getOrThrow(parseWriteSuite(["calibrate"])))).toEqual(
      StoriesSuiteCommand.WriteCalibrate({
        route: SUBSCRIPTION,
        concurrency: 2,
        catalogPath: Option.none(),
      }),
    );
    expect(
      Either.isLeft(
        Option.getOrThrow(parseWriteSuite(["calibrate", "--provider=OpenRouter", "--allow-paid"])),
      ),
    ).toBe(true);
  });
});
