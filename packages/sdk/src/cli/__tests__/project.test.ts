import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { inspectEntry, workerdEntry } from "#cli/entries";
import { parseDevVars, resolveProject } from "#cli/project";
import { memoryFileSystem, PathLive, testEnvironment } from "./fixtures";

const projectLayer = (files: ReadonlyArray<readonly [string, string]>) =>
  Layer.mergeAll(testEnvironment(), memoryFileSystem(new Map(files)), PathLive);

describe("project resolution", () => {
  it.effect("uses --entry, then package.json, then the default candidates", () =>
    Effect.gen(function* () {
      const configured = yield* resolveProject(Option.none()).pipe(
        Effect.provide(
          projectLayer([
            ["/project/package.json", JSON.stringify({ reintersect: { entry: "lib/app.ts" } })],
            ["/project/lib/app.ts", ""],
            ["/project/src/app.ts", ""],
          ]),
        ),
      );
      const fallback = yield* resolveProject(Option.none()).pipe(
        Effect.provide(projectLayer([["/project/app.ts", ""]])),
      );
      const missing = yield* Effect.flip(
        resolveProject(Option.some("nope.ts")).pipe(Effect.provide(projectLayer([]))),
      );

      expect(configured).toMatchObject({
        entry: "/project/lib/app.ts",
        buildDirectory: "/project/.reintersect/build",
        devDirectory: "/project/.reintersect/dev",
      });
      expect(fallback.entry).toBe("/project/app.ts");
      expect(missing).toMatchObject({ _tag: "CliEntryNotFoundError", candidates: ["nope.ts"] });
    }),
  );

  it("reads .dev.vars like wrangler", () => {
    expect(
      parseDevVars("# comment\nexport API_KEY=\"abc\"\nPLAIN = value \nbroken line\nQUOTED='x y'"),
    ).toStrictEqual({ API_KEY: "abc", PLAIN: "value", QUOTED: "x y" });
  });

  it("generates entries that prefer the named app export", () => {
    const inspect = inspectEntry("/project/src/app.ts", "staging.reintersect.app");
    const worker = workerdEntry("/project/src/app.ts");

    expect(inspect).toContain('["app", "default"]');
    expect(inspect).toContain('import * as userModule from "/project/src/app.ts";');
    expect(inspect).toContain('manifestOf(app, { runtimeRoot: "staging.reintersect.app" })');
    expect(worker).toContain("export default { fetch:");
    expect(worker).toContain("export const app = createReintersectApp");
  });
});
