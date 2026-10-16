import { FileSystem, Path } from "@effect/platform";
import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option, Redacted } from "effect";
import { makeDevStateStore } from "#cli/devState";

const CACHED = {
  baseUrl: "https://api.reintersect.com",
  appId: "app_dev",
  signingSecret: Redacted.make("whsec_dev"),
};

describe("dev state", () => {
  it.effect("keeps the signing secret in an owner-only, git-ignored .reintersect", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      const root = yield* fs.makeTempDirectoryScoped({ prefix: "reintersect-dev-state-" });
      const stateDirectory = path.join(root, ".reintersect");

      yield* fs.makeDirectory(stateDirectory, { mode: 0o755 });

      const store = yield* makeDevStateStore({
        root,
        entry: path.join(root, "src/app.ts"),
        buildDirectory: path.join(stateDirectory, "build"),
        devDirectory: path.join(stateDirectory, "dev"),
      });

      yield* store.write(CACHED);

      const directory = yield* fs.stat(stateDirectory);
      const session = yield* fs.stat(path.join(stateDirectory, "dev", "session.json"));
      const ignored = yield* fs.readFileString(path.join(stateDirectory, ".gitignore"));
      const read = yield* store.read(CACHED.baseUrl);

      expect(directory.mode % 0o1000).toBe(0o700);
      expect(session.mode % 0o1000).toBe(0o600);
      expect(ignored).toBe("*\n");
      expect(Option.map(read, ({ appId }) => appId)).toStrictEqual(Option.some("app_dev"));
    }).pipe(Effect.scoped, Effect.provide(Layer.merge(NodeFileSystem.layer, NodePath.layer))),
  );
});
