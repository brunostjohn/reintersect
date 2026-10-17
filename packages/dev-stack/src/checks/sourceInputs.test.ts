import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { affectedSourceReadingTest } from "#checks/rules";
import { SOURCE_TEST_INPUTS } from "#checks/sourceInputs";

const SOURCE = 'import { readFileSync } from "node:fs";';
const select = (file: string, changed: readonly string[]) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    const text = yield* fs.readFileString(
      join(fileURLToPath(new URL("../../../..", import.meta.url)), file),
    );
    return affectedSourceReadingTest({ file, source: text, changed });
  }).pipe(Effect.provide(BunContext.layer));

describe("source-reading test inputs", () => {
  it.effect("declares existing repository-relative tests and input paths", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;

      const root = fileURLToPath(new URL("../../../..", import.meta.url));
      yield* Effect.forEach(Object.entries(SOURCE_TEST_INPUTS), ([file, declaration]) =>
        Effect.forEach([file, ...declaration.inputs], (input) =>
          Effect.gen(function* () {
            expect(input).not.toMatch(/^(?:\/|\.\.)/);
            expect(yield* fs.exists(join(root, input)), input).toBe(true);
          }),
        ),
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("does not pull unrelated source readers into a shared-app edit", () =>
    Effect.gen(function* () {
      const changed = ["apps/shared/src/hooks.server.ts"];

      expect(yield* select("apps/dashboard/src/hooks.server.test.ts", changed)).toBe(false);
      expect(yield* select("apps/background-jobs/src/exports/boundary.test.ts", changed)).toBe(
        false,
      );
      expect(yield* select("packages/effect/src/services/s3/service.test.ts", changed)).toBe(false);
    }),
  );

  it.effect("selects exact templates without matching similarly named files", () =>
    Effect.gen(function* () {
      const file = "apps/dashboard/src/hooks.server.test.ts";

      expect(yield* select(file, ["apps/dashboard/src/app.html"])).toBe(true);
      expect(yield* select(file, ["apps/dashboard/src/app.html.backup"])).toBe(false);
      expect(yield* select(file, ["apps/shared/src/app.html"])).toBe(false);
    }),
  );

  it.effect("keeps transitive source-graph readers and cross-workspace fixtures", () =>
    Effect.gen(function* () {
      expect(
        yield* select("apps/dashboard/src/lib/search/questionGate.svelte.test.ts", [
          "packages/effect/src/clientUtils/newDependency.ts",
        ]),
      ).toBe(true);
      expect(
        yield* select("apps/background-jobs/src/referenceContext/pipeline.test.ts", [
          "packages/effect/src/schema/referenceLines/fixtures/new.json",
        ]),
      ).toBe(true);
      expect(
        yield* select("apps/background-jobs/src/referenceContext/pipeline.test.ts", [
          "packages/effect/src/schema/referenceLines/fixtures-other/new.json",
        ]),
      ).toBe(false);
    }),
  );

  it.effect("selects a declared reader for a deleted migration without inspecting the input", () =>
    Effect.gen(function* () {
      expect(
        yield* select("packages/zero/src/__test__/notificationCompatibilityMigration.test.ts", [
          "packages/database/prisma/migrations/deleted/migration.sql",
        ]),
      ).toBe(true);
    }),
  );

  it.effect("leaves mocked and temporary IO to normal related-test discovery", () =>
    Effect.gen(function* () {
      expect(
        yield* select("apps/background-jobs/src/services/codingWorkspaceFiles.test.ts", [
          "apps/shared/src/hooks.server.ts",
        ]),
      ).toBe(false);
      expect(
        yield* select("packages/dev-stack/src/ports.test.ts", ["apps/shared/src/hooks.server.ts"]),
      ).toBe(false);
    }),
  );

  it.effect("keeps changed tests even when their declared extra inputs are empty", () =>
    Effect.gen(function* () {
      const file = "packages/effect/src/services/s3/service.test.ts";

      expect(yield* select(file, [file])).toBe(true);
    }),
  );

  it("retains conservative fallback for undeclared and changed readers", () => {
    const changed = ["apps/shared/src/hooks.server.ts"];

    expect(
      affectedSourceReadingTest({
        file: "packages/new/src/reader.test.ts",
        changed,
        source: SOURCE,
      }),
    ).toBe(true);
    expect(
      affectedSourceReadingTest({
        file: "packages/new/src/reader.test.ts",
        changed,
        source: "fs.readFileString(dynamicPath)",
      }),
    ).toBe(true);
    expect(
      affectedSourceReadingTest({
        file: "packages/new/src/plain.test.ts",
        changed,
        source: "expect(value).toBe(1)",
      }),
    ).toBe(false);
    expect(
      affectedSourceReadingTest({
        file: "apps/dashboard/src/hooks.server.test.ts",
        changed,
        source: `${SOURCE} readFileSync(newDependency)`,
      }),
    ).toBe(true);
    expect(
      affectedSourceReadingTest({
        file: "packages/effect/src/services/s3/service.test.ts",
        changed,
        source: "loadNewFixture()",
      }),
    ).toBe(true);
  });
});
