import { describe, expect, it } from "@effect/vitest";
import { Effect, Either, Option, Schema } from "effect";
import {
  checkRunGroups,
  MAX_RELATED_INPUT_CHARS,
  relatedInputsFit,
  runsRootChecks,
  shardInputs,
  turboRunArgs,
} from "#checks/runner";
import { type CheckSelection, Shard } from "#checks/types";

const decodeShard = Schema.decodeUnknownEither(Shard);

describe("Shard", () => {
  it.effect("decodes an index within its count", () =>
    Effect.gen(function* () {
      expect(yield* Schema.decodeUnknown(Shard)("1/8")).toEqual({ index: 1, count: 8 });
      expect(yield* Schema.decodeUnknown(Shard)("8/8")).toEqual({ index: 8, count: 8 });
      expect(yield* Schema.decodeUnknown(Schema.OptionFromUndefinedOr(Shard))(undefined)).toEqual(
        Option.none(),
      );
    }),
  );

  it("rejects malformed and out-of-range shards", () => {
    const rejected = ["0/8", "9/8", "1/0", "-1/8", "1.5/8", "a/8", "1/8/2", "1-8", "", "/8"];

    expect(rejected.filter((value) => Either.isRight(decodeShard(value)))).toEqual([]);
  });
});

describe("shard inputs", () => {
  it("forwards Vitest sharding only when a shard is selected", () => {
    expect(shardInputs(Option.none())).toEqual([]);
    expect(shardInputs(Option.some({ index: 3, count: 8 }))).toEqual(["--shard=3/8"]);
  });

  it("keeps root checks on unsharded runs and the first shard", () => {
    expect(runsRootChecks(Option.none())).toBe(true);
    expect(runsRootChecks(Option.some({ index: 1, count: 8 }))).toBe(true);
    expect(runsRootChecks(Option.some({ index: 2, count: 8 }))).toBe(false);
  });
});

describe("turboRunArgs", () => {
  it("streams serial package output and keeps non-serial invocations unchanged", () => {
    expect(
      turboRunArgs({ task: "test:ci", serial: true, projects: ["@fixture/app"], inputs: [] }),
    ).toEqual([
      "exec",
      "turbo",
      "run",
      "test:ci",
      "--continue=dependencies-successful",
      "--concurrency=1",
      "--log-order=stream",
      "--filter=@fixture/app",
    ]);
    expect(
      turboRunArgs({
        task: "test:changed",
        serial: false,
        projects: ["@fixture/app", "@fixture/shared"],
        inputs: ["/repo/packages/shared/src/index.ts"],
      }),
    ).toEqual([
      "exec",
      "turbo",
      "run",
      "test:changed",
      "--continue=dependencies-successful",
      "--filter=@fixture/app",
      "--filter=@fixture/shared",
      "--",
      "/repo/packages/shared/src/index.ts",
    ]);
  });

  it("preserves dry-run output while streaming serial cache probes", () => {
    expect(
      turboRunArgs({
        task: "test:ci",
        serial: true,
        dryRun: true,
        projects: ["@fixture/app"],
        inputs: ["--shard=1/12"],
      }),
    ).toEqual([
      "exec",
      "turbo",
      "run",
      "test:ci",
      "--dry=json",
      "--continue=dependencies-successful",
      "--concurrency=1",
      "--log-order=stream",
      "--filter=@fixture/app",
      "--",
      "--shard=1/12",
    ]);
  });

  it("passes shard flags to every runner ahead of related files", () => {
    const shard = shardInputs(Option.some({ index: 2, count: 8 }));

    expect(
      turboRunArgs({ task: "test:ci", serial: true, projects: [], inputs: shard }).slice(5),
    ).toEqual(["--concurrency=1", "--log-order=stream", "--", "--shard=2/8"]);
    expect(
      turboRunArgs({
        task: "test:changed:ci",
        serial: true,
        projects: ["@fixture/app"],
        inputs: [...shard, "/repo/packages/app/src/index.ts"],
      }).slice(5),
    ).toEqual([
      "--concurrency=1",
      "--log-order=stream",
      "--filter=@fixture/app",
      "--",
      "--shard=2/8",
      "/repo/packages/app/src/index.ts",
    ]);
  });
});

describe("checkRunGroups", () => {
  const selection = (related: ReadonlyArray<string>): CheckSelection => ({
    base: "origin/dev",
    changed: related,
    related,
    full: [],
    projects: [
      {
        name: "@fixture/app",
        path: "apps/app",
        directory: "/repo/apps/app",
        scripts: { "test:ci": "vitest run", "test:changed:ci": "vitest related" },
      },
    ],
    reasons: [],
  });
  const groups = (related: ReadonlyArray<string>) =>
    checkRunGroups({
      selection: selection(related),
      task: "test:ci",
      relatedTask: "test:changed:ci",
      tests: true,
      shard: Option.some({ index: 1, count: 12 }),
    }).map((group) => ({ task: group.task, inputs: group.inputs.length }));

  it("runs related tests while the changed files fit on one command line", () => {
    expect(groups(["/repo/app/src/a.ts", "/repo/app/src/b.ts"])).toEqual([
      { task: "test:changed:ci", inputs: 3 },
    ]);
  });

  it("runs the full suite once the changed files would overflow the command line", () => {
    const related = Array.from(
      { length: Math.ceil(MAX_RELATED_INPUT_CHARS / 40) + 1 },
      (_, index) => `/repo/app/src/generated/module-number-${index}.ts`,
    );

    expect(relatedInputsFit(related)).toBe(false);
    expect(groups(related)).toEqual([{ task: "test:ci", inputs: 1 }]);
  });
});
