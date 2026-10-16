import { FileSystem, Path } from "@effect/platform";
import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Layer, Option, Redacted } from "effect";
import { resolveCliAuth } from "#cli/auth";
import { CliCredentials, type StoredCredentials } from "#cli/credentials";
import { CliSignedOutError } from "#cli/errors";
import { testEnvironment } from "./fixtures";

const STORED: StoredCredentials = {
  version: 1,
  baseUrl: "https://api.reintersect.com",
  apiKey: Redacted.make("rei_stored"),
  expiresAt: null,
  member: { id: "member_1", name: "Bruno", email: "bruno@example.com" },
  workspace: { id: "org_1", name: "Acme" },
};

const credentialsIn = (configHome: string, environment = {}) =>
  CliCredentials.Default.pipe(
    Layer.provideMerge(testEnvironment({ configHome, ...environment })),
    Layer.provideMerge(Layer.merge(NodeFileSystem.layer, NodePath.layer)),
  );

const withTempConfig = <A, E, R>(use: (configHome: string) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    const directory = yield* fs.makeTempDirectoryScoped({ prefix: "reintersect-cli-" });

    return yield* use(directory);
  }).pipe(Effect.scoped, Effect.provide(Layer.merge(NodeFileSystem.layer, NodePath.layer)));

describe("CliCredentials", () => {
  it.effect("stores the key owner-only under the config home and reads it back", () =>
    withTempConfig((configHome) =>
      Effect.gen(function* () {
        const credentials = yield* CliCredentials;
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;

        yield* credentials.write(STORED);

        const info = yield* fs.stat(credentials.file);
        const read = yield* credentials.read;
        const removed = yield* credentials.remove;
        const afterRemove = yield* credentials.read;

        expect(credentials.file).toBe(path.join(configHome, "reintersect", "credentials.json"));
        expect(info.mode % 0o1000).toBe(0o600);
        expect(Option.map(read, ({ apiKey }) => Redacted.value(apiKey))).toStrictEqual(
          Option.some("rei_stored"),
        );
        expect(removed).toBe(true);
        expect(afterRemove).toStrictEqual(Option.none());
      }).pipe(Effect.provide(credentialsIn(configHome))),
    ),
  );

  it.effect("reports a corrupt file instead of guessing", () =>
    withTempConfig((configHome) =>
      Effect.gen(function* () {
        const credentials = yield* CliCredentials;
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;

        yield* fs.makeDirectory(path.dirname(credentials.file), { recursive: true });
        yield* fs.writeFileString(credentials.file, "{nope");

        const read = yield* Effect.flip(credentials.read);

        expect(read).toMatchObject({ _tag: "CliCredentialsError", operation: "read" });
      }).pipe(Effect.provide(credentialsIn(configHome))),
    ),
  );
});

describe("resolveCliAuth", () => {
  it.effect("prefers REINTERSECT_API_KEY, then the stored sign-in", () =>
    withTempConfig((configHome) =>
      Effect.gen(function* () {
        const fromEnvironment = yield* resolveCliAuth.pipe(
          Effect.provide(
            credentialsIn(configHome, { apiKey: Option.some(Redacted.make("rei_env")) }),
          ),
        );

        yield* Effect.flatMap(CliCredentials, (credentials) => credentials.write(STORED)).pipe(
          Effect.provide(credentialsIn(configHome)),
        );

        const stored = yield* resolveCliAuth.pipe(Effect.provide(credentialsIn(configHome)));
        const elsewhere = yield* Effect.exit(
          resolveCliAuth.pipe(
            Effect.provide(
              credentialsIn(configHome, { baseUrl: Option.some("http://localhost:4000/") }),
            ),
          ),
        );

        expect(fromEnvironment).toMatchObject({
          baseUrl: "https://api.reintersect.com",
          source: "environment",
        });
        expect(Redacted.value(fromEnvironment.apiKey)).toBe("rei_env");
        expect(stored).toMatchObject({ source: "credentials" });
        expect(elsewhere).toStrictEqual(
          Exit.fail(
            new CliSignedOutError({
              baseUrl: "http://localhost:4000",
              signedInTo: "https://api.reintersect.com",
            }),
          ),
        );
      }),
    ),
  );

  it.effect("asks for a sign-in when nothing is stored", () =>
    withTempConfig((configHome) =>
      Effect.gen(function* () {
        const result = yield* Effect.exit(
          resolveCliAuth.pipe(Effect.provide(credentialsIn(configHome))),
        );

        expect(result).toStrictEqual(
          Exit.fail(new CliSignedOutError({ baseUrl: "https://api.reintersect.com" })),
        );
      }),
    ),
  );
});
