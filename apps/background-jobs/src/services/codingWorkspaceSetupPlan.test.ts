import { describe, expect, it } from "@effect/vitest";
import { Cause, Chunk, Deferred, Effect, Exit, Ref } from "effect";
import { executeSetupDag } from "./codingSetupDag";
import { buildWorkspaceSetupDag } from "./codingWorkspaceSetupPlan";
import { CodingWorkspaceSetupError } from "./codingWorkspaceSetupTypes";

const TOOLS = ["node", "npm", "bun", "pnpm", "yarn", "uv", "python"];
const VERSIONS = new Map(TOOLS.map((tool) => [tool, "1.2.3"]));

const commandLabel = (operation: string, command: string) => {
  if (operation === "provision tool") {
    if (command.includes("uv python install")) return "provision:python";
    if (command.includes("https://astral.sh/uv/")) return "provision:uv";
    if (command.includes("@yarnpkg/cli-dist@")) return "provision:yarn";
    if (command.includes('"node-$node_os-$node_arch"')) return "provision:node";
    return `provision:${/\b(node|npm|bun|pnpm|yarn)@/.exec(command)?.[1]}`;
  }
  if (operation === "validate tools")
    return `validate:${/command -v '([^']+)'/.exec(command)?.[1]}`;
  if (operation === "install system packages") return "system";
  if (operation === "start Docker") return "docker";
  if (operation === "pull Docker image")
    return command.includes("redis") ? "pull:redis" : "pull:postgres";
  return command;
};

const rendezvous = (
  started: Deferred.Deferred<void>,
  peers: ReadonlyArray<Deferred.Deferred<void>>,
) =>
  Deferred.succeed(started, undefined).pipe(
    Effect.zipRight(Effect.forEach(peers, Deferred.await, { discard: true })),
  );

describe("workspace setup plan behavior", () => {
  it.effect("overlaps independent lanes and joins them in dependency order", () =>
    Effect.gen(function* () {
      const completed = yield* Ref.make<ReadonlyArray<string>>([]);
      const nodeStarted = yield* Deferred.make<void>();
      const uvStarted = yield* Deferred.make<void>();
      const cacheStarted = yield* Deferred.make<void>();
      const dockerStarted = yield* Deferred.make<void>();
      const redisStarted = yield* Deferred.make<void>();
      const postgresStarted = yield* Deferred.make<void>();
      const nodeValidationStarted = yield* Deferred.make<void>();
      const npmValidationStarted = yield* Deferred.make<void>();

      const requirements: Readonly<Record<string, ReadonlyArray<string>>> = {
        "provision:npm": ["provision:node"],
        "provision:bun": ["provision:npm"],
        "provision:pnpm": ["provision:npm"],
        "provision:yarn": ["provision:npm"],
        "provision:python": ["provision:uv"],
        system: [],
        "setup-one": ["system", ...TOOLS.map((tool) => `provision:${tool}`)],
        "setup-two": ["setup-one"],
        cache: ["setup-two"],
        docker: [],
        "pull:redis": ["docker"],
        "pull:postgres": ["docker"],
        "init-one": ["cache", "pull:redis", "pull:postgres"],
        "init-two": ["init-one"],
      };
      const gates: Readonly<Record<string, Effect.Effect<void>>> = {
        "provision:node": rendezvous(nodeStarted, [uvStarted]),
        "provision:uv": rendezvous(uvStarted, [nodeStarted]),
        docker: Deferred.succeed(dockerStarted, undefined).pipe(Effect.asVoid),
        cache: rendezvous(cacheStarted, [dockerStarted, redisStarted, postgresStarted]),
        "pull:redis": rendezvous(redisStarted, [postgresStarted]),
        "pull:postgres": rendezvous(postgresStarted, [redisStarted]),
        "validate:node": rendezvous(nodeValidationStarted, [npmValidationStarted]),
        "validate:npm": rendezvous(npmValidationStarted, [nodeValidationStarted]),
      };
      const operation = (label: string) =>
        Effect.gen(function* () {
          const finished = yield* Ref.get(completed);
          const required = label.startsWith("validate:")
            ? ["init-two"]
            : (requirements[label] ?? []);
          expect(finished).toEqual(expect.arrayContaining([...required]));

          yield* gates[label] ?? Effect.void;
          yield* Ref.update(completed, (values) => [...values, label]);
          return { output: "1.2.3" };
        });
      const plan = buildWorkspaceSetupDag({
        configuration: {
          version: 1,
          toolchain: { system_packages: ["make"], setup: ["setup-one", "setup-two"] },
          docker: { images: ["redis:7", "postgres:17"] },
          workspace: { init: ["init-one", "init-two"] },
        },
        repositoryId: "repository-1",
        requestedTools: TOOLS,
        requestedVersions: VERSIONS,
        run: (stage, command) => operation(commandLabel(stage, command)),
        restoreCache: operation("cache").pipe(Effect.asVoid),
      });

      yield* executeSetupDag(plan);
      const finished = yield* Ref.get(completed);
      expect(finished).toHaveLength(23);
      expect(finished.filter((label) => label.startsWith("validate:"))).toHaveLength(7);
    }),
  );

  it.effect("waits for cache and Docker before validation when initialization is absent", () =>
    Effect.gen(function* () {
      const cacheStarted = yield* Deferred.make<void>();
      const pullStarted = yield* Deferred.make<void>();
      const completed = yield* Ref.make<ReadonlyArray<string>>([]);

      const plan = buildWorkspaceSetupDag({
        configuration: { version: 1, docker: { images: ["redis:7"] } },
        repositoryId: "repository-1",
        requestedTools: ["node"],
        requestedVersions: new Map([["node", "24"]]),
        restoreCache: Deferred.succeed(cacheStarted, undefined).pipe(
          Effect.zipRight(Deferred.await(pullStarted)),
          Effect.zipRight(Ref.update(completed, (values) => [...values, "cache"])),
        ),
        run: (operation) =>
          Effect.gen(function* () {
            if (operation === "pull Docker image") {
              yield* Deferred.succeed(pullStarted, undefined);
              yield* Deferred.await(cacheStarted);
            }
            if (operation === "validate tools") {
              expect(yield* Ref.get(completed)).toEqual(
                expect.arrayContaining(["cache", "pull Docker image"]),
              );
            }
            yield* Ref.update(completed, (values) => [...values, operation]);
            return { output: "v24.18.0" };
          }),
      });

      yield* executeSetupDag(plan);
      expect((yield* Ref.get(completed)).at(-1)).toBe("validate tools");
    }),
  );

  it.effect("prevents downstream setup after a failed prerequisite", () =>
    Effect.forEach(
      ["install system packages", "run toolchain setup", "pull Docker image"],
      (failingStage) =>
        Effect.gen(function* () {
          const started = yield* Ref.make<ReadonlyArray<string>>([]);
          const failure = new CodingWorkspaceSetupError({
            operation: failingStage,
            message: "failed prerequisite",
          });
          const plan = buildWorkspaceSetupDag({
            configuration: {
              version: 1,
              toolchain: { system_packages: ["make"], setup: ["setup-one", "setup-two"] },
              docker: { images: ["redis:7"] },
              workspace: { init: ["init-one"] },
            },
            repositoryId: "repository-1",
            requestedTools: ["node"],
            requestedVersions: new Map([["node", "24"]]),
            restoreCache: Effect.void,
            run: (operation, command) =>
              Effect.gen(function* () {
                yield* Ref.update(started, (values) => [...values, operation]);
                if (operation === failingStage) return yield* failure;
                return { output: command };
              }),
          });
          const exit = yield* executeSetupDag(plan).pipe(Effect.exit);

          expect(Exit.isFailure(exit)).toBe(true);
          if (Exit.isFailure(exit))
            expect(Chunk.toReadonlyArray(Cause.failures(exit.cause))).toEqual([failure]);
          const ran = yield* Ref.get(started);
          expect(ran).not.toContain("initialize workspace");
          expect(ran).not.toContain("validate tools");
          if (failingStage === "install system packages")
            expect(ran).not.toContain("run toolchain setup");
        }),
    ),
  );

  it.effect("validates pinned tools and trusts the image manifest for the rest", () =>
    Effect.gen(function* () {
      const validated = yield* Ref.make<ReadonlyArray<string>>([]);
      const plan = buildWorkspaceSetupDag({
        configuration: { version: 1, toolchain: { versions: { pnpm: "11.15.1" } } },
        repositoryId: "repository-1",
        requestedTools: ["node", "pnpm", "yarn"],
        requestedVersions: new Map([["pnpm", "11.15.1"]]),
        restoreCache: Effect.void,
        run: (operation, command) =>
          Ref.update(validated, (values) =>
            operation === "validate tools" ? [...values, command] : values,
          ).pipe(Effect.as({ output: "11.15.1" })),
      });

      yield* executeSetupDag(plan);

      expect([...(yield* Ref.get(validated))].sort()).toEqual([
        "command -v 'pnpm' >/dev/null && pnpm --version",
        "command -v 'yarn' >/dev/null && yarn --version",
      ]);
    }),
  );

  it.effect("enforces an explicit patch version when the native pin is broader", () =>
    Effect.gen(function* () {
      const plan = buildWorkspaceSetupDag({
        configuration: { version: 1, toolchain: { versions: { node: "22.20.0" } } },
        repositoryId: "repository-1",
        requestedTools: ["node"],
        requestedVersions: new Map([["node", "22"]]),
        restoreCache: Effect.void,
        run: () => Effect.succeed({ output: "v22.21.0" }),
      });
      const exit = yield* executeSetupDag(plan).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit)) {
        expect(Chunk.toReadonlyArray(Cause.failures(exit.cause))).toEqual([
          new CodingWorkspaceSetupError({
            operation: "validate native pins",
            message: "This coding environment doesn't provide node version 22.20.0.",
          }),
        ]);
      }
    }),
  );
});
