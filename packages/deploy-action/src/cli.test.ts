import { FileSystem, Path } from "@effect/platform";
import { NodeContext } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Layer } from "effect";
import { ReintersectCliLive } from "./cli";
import { ReintersectCliNotFoundError } from "./errors";
import { ReintersectCli } from "./services";

const FAKE_CLI = `#!/bin/sh
printf '{"args":"%s","key":"%s"}' "$*" "$REINTERSECT_API_KEY"
exit 3
`;

const EXECUTABLE_MODE = 0o755;

const projectWithCli = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const root = yield* fs.makeTempDirectoryScoped();
  const bin = path.join(root, "node_modules", ".bin");
  const project = path.join(root, "apps", "release-gate");

  yield* fs.makeDirectory(bin, { recursive: true });
  yield* fs.makeDirectory(project, { recursive: true });
  yield* fs.writeFileString(path.join(bin, "reintersect"), FAKE_CLI);
  yield* fs.chmod(path.join(bin, "reintersect"), EXECUTABLE_MODE);

  return { root, project };
});

const TestLayer = ReintersectCliLive.pipe(Layer.provideMerge(NodeContext.layer));

describe("ReintersectCliLive", () => {
  it.scoped("finds the CLI in a parent node_modules and captures its output and exit code", () =>
    Effect.gen(function* () {
      const cli = yield* ReintersectCli;

      const { project } = yield* projectWithCli;
      const capture = yield* cli.capture({
        directory: project,
        args: ["deploy", "--json"],
        env: { REINTERSECT_API_KEY: "reidep_test" },
      });

      expect(capture.exitCode).toBe(3);
      expect(JSON.parse(capture.stdout)).toEqual({ args: "deploy --json", key: "reidep_test" });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.scoped("fails when no node_modules above the project has the CLI", () =>
    Effect.gen(function* () {
      const cli = yield* ReintersectCli;
      const fs = yield* FileSystem.FileSystem;

      const directory = yield* fs.makeTempDirectoryScoped();
      const exit = yield* cli.capture({ directory, args: ["check"], env: {} }).pipe(Effect.exit);

      expect(exit).toEqual(Exit.fail(new ReintersectCliNotFoundError({ directory })));
    }).pipe(Effect.provide(TestLayer)),
  );
});
