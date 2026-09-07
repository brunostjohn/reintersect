import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Ref } from "effect";
import { executeSetupDag } from "./codingSetupDag";
import { buildWorkspaceSetupDag } from "./codingWorkspaceSetupPlan";

describe("workspace script scheduling", () => {
  it.effect(
    "runs anonymous roots and parallel strings together, then joins every preceding entry",
    () =>
      Effect.gen(function* () {
        const left = yield* Deferred.make<void>();
        const right = yield* Deferred.make<void>();
        const root = yield* Deferred.make<void>();
        const group = yield* Deferred.make<void>();
        const completed = yield* Ref.make<ReadonlyArray<string>>([]);

        const plan = buildWorkspaceSetupDag({
          configuration: {
            version: 1,
            workspace: {
              init: [
                { parallel: ["left", "right"], requires: {} },
                { command: "root", after: [], requires: {} },
                "join",
              ],
            },
          },
          repositoryId: "scripts",
          requestedTools: [],
          requestedVersions: new Map(),
          restoreCache: Effect.void,
          run: (_, command) =>
            Effect.gen(function* () {
              const gates: Readonly<Record<string, Effect.Effect<unknown>>> = {
                left: Deferred.succeed(left, undefined).pipe(
                  Effect.zipRight(Deferred.await(right)),
                  Effect.zipRight(Deferred.await(root)),
                ),
                right: Deferred.succeed(right, undefined).pipe(
                  Effect.zipRight(Deferred.await(left)),
                  Effect.zipRight(Deferred.succeed(group, undefined)),
                ),
                root: Deferred.succeed(root, undefined).pipe(
                  Effect.zipRight(Deferred.await(group)),
                ),
                join: Ref.get(completed).pipe(
                  Effect.tap((values) =>
                    Effect.sync(() =>
                      expect(values).toEqual(expect.arrayContaining(["left", "right", "root"])),
                    ),
                  ),
                ),
              };
              yield* gates[command] ?? Effect.void;
              yield* Ref.update(completed, (values) => [...values, command]);
              return { output: "" };
            }),
        });

        yield* executeSetupDag(plan);
        expect((yield* Ref.get(completed)).at(-1)).toBe("join");
      }),
  );

  it.effect(
    "waits for one required image while another image and an unrelated tool are unfinished",
    () =>
      Effect.gen(function* () {
        const script = yield* Deferred.make<void>();
        const slowImage = yield* Deferred.make<void>();
        const slowTool = yield* Deferred.make<void>();
        const ready = yield* Ref.make(false);

        const plan = buildWorkspaceSetupDag({
          configuration: {
            version: 1,
            docker: { images: ["redis:7", "postgres:17", "redis:7"] },
            toolchain: { tools: ["node", "uv"] },
            workspace: {
              init: [{ command: "selective", requires: { tools: ["node"], images: ["redis:7"] } }],
            },
          },
          repositoryId: "selective",
          requestedTools: ["node", "uv"],
          requestedVersions: new Map([
            ["node", "1.2.3"],
            ["uv", "1.2.3"],
          ]),
          restoreCache: Effect.void,
          run: (operation, command) =>
            Effect.gen(function* () {
              if (operation === "provision tool" && command.includes("astral.sh")) {
                yield* Deferred.succeed(slowTool, undefined);
                yield* Deferred.await(script);
              }
              yield* Effect.if(command.includes("postgres"), {
                onTrue: () =>
                  Deferred.succeed(slowImage, undefined).pipe(
                    Effect.zipRight(Deferred.await(script)),
                  ),
                onFalse: () => Ref.set(ready, true),
              }).pipe(Effect.when(() => operation === "pull Docker image"));
              if (command === "selective") {
                expect(yield* Ref.get(ready)).toBe(true);
                yield* Deferred.await(slowImage);
                yield* Deferred.await(slowTool);
                yield* Deferred.succeed(script, undefined);
              }
              return { output: "1.2.3" };
            }),
        });

        expect(plan.filter(({ id }) => id.startsWith("docker-pull:"))).toHaveLength(2);
        yield* executeSetupDag(plan);
      }),
  );

  it.effect("starts a named dependent as soon as its prerequisite completes", () =>
    Effect.gen(function* () {
      const dependent = yield* Deferred.make<void>();
      const prerequisite = yield* Ref.make(false);

      const plan = buildWorkspaceSetupDag({
        configuration: {
          version: 1,
          toolchain: {
            setup: [
              { command: "slow", after: [], requires: {} },
              { id: "ready", command: "ready", after: [], requires: {} },
              { command: "dependent", after: ["ready"], requires: {} },
            ],
          },
        },
        repositoryId: "named",
        requestedTools: [],
        requestedVersions: new Map(),
        restoreCache: Effect.void,
        run: (_, command) =>
          Effect.gen(function* () {
            if (command === "slow") yield* Deferred.await(dependent);
            if (command === "ready") yield* Ref.set(prerequisite, true);
            if (command === "dependent") {
              expect(yield* Ref.get(prerequisite)).toBe(true);
              yield* Deferred.succeed(dependent, undefined);
            }
            return { output: "" };
          }),
      });

      yield* executeSetupDag(plan);
    }),
  );
});

it.effect("an unpinned package manager waits for its pinned runtime", () =>
  Effect.gen(function* () {
    const installed = yield* Ref.make(false);
    const plan = buildWorkspaceSetupDag({
      configuration: {
        version: 1,
        toolchain: { setup: [{ command: "npm ci", after: [], requires: { tools: ["npm"] } }] },
      },
      repositoryId: "runtime",
      requestedTools: ["node", "npm"],
      requestedVersions: new Map([["node", "22"]]),
      restoreCache: Effect.void,
      run: (operation, command) =>
        Effect.gen(function* () {
          if (operation === "provision tool")
            yield* Effect.yieldNow().pipe(Effect.zipRight(Ref.set(installed, true)));
          if (command === "npm ci") expect(yield* Ref.get(installed)).toBe(true);
          return { output: "22" };
        }),
    });

    expect(plan.find(({ id }) => id === "script:toolchain:0:0")?.dependencies).toContain(
      "provision:node",
    );
    yield* executeSetupDag(plan);
  }),
);
