import { join } from "node:path";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { expect, it } from "@effect/vitest";
import { Effect, Either, Schema } from "effect";
import { affectedJobs } from "#checks/jobs";
import { planChecks, readPlan } from "#checks/plan";
import { CheckPlan, type CheckSelection } from "#checks/types";
import { readCommand } from "#process";

it.scopedLive("sizes plans from runnable test inventories and relocates saved paths", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    const cwd = yield* fs.makeTempDirectoryScoped();
    yield* readCommand({ command: "git", args: ["init", "--quiet"], cwd });
    yield* fs.makeDirectory(join(cwd, "packages/app/e2e"), { recursive: true });
    yield* fs.makeDirectory(join(cwd, "packages/other"), { recursive: true });
    const selection: CheckSelection = {
      base: "base",
      changed: ["packages/app/index.ts"],
      related: [join(cwd, "packages/app/index.ts")],
      full: [],
      projects: [
        {
          name: "app",
          path: join(cwd, "packages/app"),
          directory: "packages/app",
          scripts: { "test:ci": "vitest run" },
        },
      ],
      reasons: [],
    };
    expect((yield* planChecks({ cwd, selection, buildSelection: selection })).shardCount).toBe(1);
    yield* fs.writeFileString(join(cwd, "packages/app/e2e/ignored.spec.ts"), "");
    yield* fs.writeFileString(join(cwd, "packages/other/ignored.test.ts"), "");
    yield* Effect.forEach(
      Array.from({ length: 80 }, (_, i) => i),
      (i) => fs.writeFileString(join(cwd, `packages/app/${i}.test.ts`), ""),
    );
    expect((yield* planChecks({ cwd, selection, buildSelection: selection })).shardCount).toBe(1);
    yield* fs.writeFileString(join(cwd, "packages/app/extra.spec.ts"), "");
    const plan = yield* planChecks({ cwd, selection, buildSelection: selection });
    expect(plan.shardCount).toBe(2);
    const runtimePlan = yield* planChecks({
      cwd,
      selection: {
        ...selection,
        projects: [{ ...selection.projects[0]!, name: "@reintersect/dev-stack" }],
      },
      buildSelection: {
        ...selection,
        projects: [{ ...selection.projects[0]!, name: "@reintersect/rsvp-mail-worker" }],
      },
    });
    expect(runtimePlan.jobs.rsvp).toBe(true);
    expect(runtimePlan.jobs.dashboard).toBe(false);
    expect(runtimePlan.jobs.shared).toBe(false);
    expect(runtimePlan.jobs.perf).toBe(false);

    expect(plan.selection?.related).toEqual(["packages/app/index.ts"]);
    expect(plan.selection?.projects[0]?.path).toBe("packages/app");
    const path = join(cwd, "plan.json");
    yield* fs.writeFileString(path, JSON.stringify(plan));
    const restored = yield* readPlan({ cwd: "/different/checkout", path, shardCount: 2 });
    expect(restored.selection?.related).toEqual(["/different/checkout/packages/app/index.ts"]);
    expect(restored.selection?.projects[0]?.path).toBe("/different/checkout/packages/app");
    expect(restored.buildSelection?.projects[0]?.path).toBe("/different/checkout/packages/app");
    expect(restored.selection?.changed).toEqual(selection.changed);
    const mismatched = yield* readPlan({ cwd, path, shardCount: 12 }).pipe(Effect.flip);
    expect(mismatched._tag).toBe("StackConfigurationError");
    yield* fs.writeFileString(path, "{}");
    const malformed = yield* readPlan({ cwd, path }).pipe(Effect.flip);
    expect(malformed._tag).toBe("ParseError");
    expect(
      Either.isLeft(
        Schema.decodeUnknownEither(CheckPlan)({
          ...plan,
          selection: {
            ...selection,
            projects: [{ name: "app", path: "packages/app", directory: "packages/app" }],
          },
        }),
      ),
    ).toBe(true);
    yield* Effect.forEach(
      Array.from({ length: 1000 }, (_, i) => i),
      (i) => fs.writeFileString(join(cwd, `packages/app/more-${i}.test.ts`), ""),
    );
    expect((yield* planChecks({ cwd, selection, buildSelection: selection })).shardCount).toBe(12);
    expect(
      (yield* planChecks({
        cwd,
        selection: { ...selection, projects: [] },
        buildSelection: selection,
      })).shardCount,
    ).toBe(1);
    expect(yield* planChecks({ cwd, selection: null, buildSelection: null })).toEqual({
      selection: null,
      buildSelection: null,
      shardCount: 12,
      jobs: affectedJobs(null),
    });
    yield* fs.writeFileString(
      path,
      JSON.stringify({
        selection: null,
        buildSelection: null,
        shardCount: 12,
        jobs: affectedJobs(null),
      }),
    );
    expect((yield* readPlan({ cwd, path })).selection).toBeNull();
    expect(
      Either.isLeft(Schema.decodeUnknownEither(CheckPlan)({ selection: {}, shardCount: 0 })),
    ).toBe(true);
  }).pipe(Effect.provide(BunContext.layer)),
);
