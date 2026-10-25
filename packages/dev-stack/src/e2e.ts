import { FileSystem } from "@effect/platform";
import { Clock, Console, Effect, Match, Schema } from "effect";
import { compose, requireLease, waitFor } from "#compose";
import { e2eBuildMode, runE2eFrontendBuild } from "#e2e-build";
import { claimE2eLifecycle, releaseE2eLifecycle, requireE2eLifecycle } from "#e2e-lifecycle";
import { createE2eEnvironment, createE2ePrismaEnvironment } from "#environment";
import { sharedPort } from "#identity";
import { startManagedProcess } from "#managed-process";
import { reclaimPorts } from "#ports";
import { runCommand } from "#process";
import { leaseStack, releaseStackIfUnused } from "#registry";
import { currentStackSource } from "#source";
import { E2eApp, StackConfigurationError, type StackLease, type StackRuntime } from "#types";

const UNDEPLOYED_SHARED_BUILD = { APP_DEPLOYMENT_ENV: "", CI: "", VERCEL: "" };

interface E2eRun {
  readonly runtime: StackRuntime;
  readonly lease: StackLease;
  readonly app: E2eApp;
}

const selectE2eApp = Effect.fn("devStack.selectE2eApp")(function* (runtime: StackRuntime) {
  const app = runtime.environment.STACK_E2E_APP ?? "dashboard";

  if (!Schema.is(E2eApp)(app)) {
    return yield* new StackConfigurationError({ message: `Unsupported E2E app: ${app}` });
  }

  return app;
});

const e2eFrontend = ({ runtime, lease, app }: E2eRun) => {
  const environment = createE2eEnvironment(lease, runtime.environment);

  return Match.value(app).pipe(
    Match.when("dashboard", () => ({
      port: lease.ports.e2e.dashboard,
      build: ["--filter", "@reintersect/dashboard", "exec", "vite", "build"],
      environment,
    })),
    Match.when("shared", () => ({
      port: sharedPort(lease.ports.e2e),
      build: ["--filter", "@reintersect/shared", "build"],
      environment: {
        ...environment,
        ...UNDEPLOYED_SHARED_BUILD,
        STACK_SHARED_URL: `http://127.0.0.1:${sharedPort(lease.ports.e2e)}`,
      },
    })),
    Match.exhaustive,
  );
};

const prepareE2eData = Effect.fn("devStack.prepareE2eData")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  const environment = createE2ePrismaEnvironment(lease, runtime.environment);

  yield* runCommand({
    command: "pnpm",
    args: ["exec", "turbo", "run", "db:generate", "--filter", "@reintersect/database"],
    cwd: runtime.cwd,
    environment,
  });
  yield* runCommand({
    command: "pnpm",
    args: [
      "--filter",
      "@reintersect/database",
      "exec",
      "prisma",
      "db",
      "execute",
      "--file",
      "./prisma/reset.sql",
    ],
    cwd: runtime.cwd,
    environment,
  });
  yield* runCommand({
    command: "pnpm",
    args: [
      "--filter",
      "@reintersect/database",
      "exec",
      "prisma",
      "db",
      "push",
      "--accept-data-loss",
    ],
    cwd: runtime.cwd,
    environment,
  });
  yield* runCommand({
    command: "pnpm",
    args: ["--filter", "@reintersect/database", "db:objects:apply"],
    cwd: runtime.cwd,
    environment,
  });
  yield* runCommand({
    command: "pnpm",
    args: ["--filter", "@reintersect/database", "exec", "prisma", "db", "seed"],
    cwd: runtime.cwd,
    environment,
  });
  if ((runtime.environment.E2E_LOADTEST_SEED ?? "1") === "1") {
    yield* Effect.forEach(
      [
        "loadtest-heavy-posts.ts",
        "loadtest-replies.ts",
        "loadtest-dms.ts",
        "loadtest-notifications.ts",
        "loadtest-agents.ts",
        "loadtest-agent-conversations.ts",
        "loadtest-agent-coding-turn.ts",
      ],
      (script) =>
        runCommand({
          command: "bun",
          args: [`packages/database/scripts/${script}`],
          cwd: runtime.cwd,
          environment,
        }),
      { discard: true },
    );
  }
});

const runManagedProcesses = Effect.fn("devStack.runManagedE2eProcesses")((run: E2eRun) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { runtime, lease, app } = run;
      const environment = createE2eEnvironment(lease, runtime.environment);
      const frontend = e2eFrontend(run);
      const backend = yield* startManagedProcess({
        label: "backend",
        command: "bun",
        args: ["run", "src/index.ts"],
        cwd: `${runtime.cwd}/apps/backend`,
        environment: { ...environment, PORT: String(lease.ports.e2e.backend) },
      });
      const worker = yield* startManagedProcess({
        label: "worker",
        command: "bun",
        args: ["run", "src/index.ts"],
        cwd: `${runtime.cwd}/apps/background-jobs`,
        environment: {
          ...environment,
          PORT: String(lease.ports.e2e.worker),
          REINTERSECT_WORKER: "1",
        },
      });
      yield* waitFor(
        runtime,
        lease,
        [
          `http-get://127.0.0.1:${lease.ports.e2e.backend}/healthz`,
          `http-get://127.0.0.1:${lease.ports.e2e.worker}/healthz`,
        ],
        true,
      );
      const server = yield* startManagedProcess({
        label: app,
        command: "pnpm",
        args: [
          "exec",
          "vite",
          "preview",
          "--host",
          "127.0.0.1",
          "--port",
          String(frontend.port),
          "--strictPort",
        ],
        cwd: `${runtime.cwd}/apps/${app}`,
        environment: frontend.environment,
      });

      return yield* Effect.raceAll([backend.exitCode, worker.exitCode, server.exitCode]).pipe(
        Effect.flatMap(
          (exitCode) =>
            new StackConfigurationError({
              message: `Managed E2E service exited with status ${Number(exitCode)}`,
            }),
        ),
      );
    }),
  ),
);

const teardownE2e = Effect.fn("devStack.teardownE2e")((runtime: StackRuntime, lease: StackLease) =>
  compose(runtime, lease, ["down", "--volumes", "--remove-orphans", "--timeout", "120"], true),
);

const reclaimE2ePorts = Effect.fn("devStack.reclaimE2ePorts")(
  (runtime: StackRuntime, lease: StackLease) =>
    reclaimPorts({
      cwd: runtime.cwd,
      ports: [
        lease.ports.e2e.backend,
        lease.ports.e2e.worker,
        lease.ports.e2e.dashboard,
        sharedPort(lease.ports.e2e),
      ],
    }),
);

const startE2eProcesses = Effect.fn("devStack.startE2eProcesses")((run: E2eRun) =>
  Effect.gen(function* () {
    const { runtime, lease } = run;
    const environment = createE2eEnvironment(lease, runtime.environment);
    yield* teardownE2e(runtime, lease);
    yield* compose(runtime, lease, ["up", "-d", "redis", "postgres", "meilisearch"], true);
    yield* waitFor(
      runtime,
      lease,
      [
        `tcp:127.0.0.1:${lease.ports.e2e.postgres}`,
        `tcp:127.0.0.1:${lease.ports.e2e.redis}`,
        `tcp:127.0.0.1:${lease.ports.e2e.meilisearch}`,
      ],
      true,
    );
    yield* prepareE2eData(runtime, lease);
    yield* compose(runtime, lease, ["up", "-d", "--no-deps", "zero-cache"], true);
    yield* runCommand({
      command: "bun",
      args: ["apps/backend/scripts/meiliSetupE2e.ts"],
      cwd: runtime.cwd,
      environment,
    });
    yield* waitFor(
      runtime,
      lease,
      [`http-get://127.0.0.1:${lease.ports.e2e.zero}/keepalive`],
      true,
    );
    return yield* runManagedProcesses(run);
  }).pipe(Effect.ensuring(teardownE2e(run.runtime, run.lease).pipe(Effect.orDie))),
);

export const e2eBuild = Effect.fn("devStack.e2eBuild")(function* (runtime: StackRuntime) {
  const lease = yield* requireLease(runtime);
  const app = yield* selectE2eApp(runtime);
  yield* requireE2eLifecycle(runtime, lease);
  const frontend = e2eFrontend({ runtime, lease, app });

  return yield* runE2eFrontendBuild({
    runtime,
    app,
    args: frontend.build,
    environment: frontend.environment,
  });
});

interface BuildE2eFrontendOptions {
  readonly runtime: StackRuntime;
  readonly app: E2eApp;
  readonly script: string;
  readonly environment: Record<string, string | undefined>;
}

const buildE2eFrontend = Effect.fn("devStack.buildE2eFrontend")(function* ({
  runtime,
  app,
  script,
  environment,
}: BuildE2eFrontendOptions) {
  const machineIdentity = script.includes(":ci")
    ? [
        `--token=${environment.INFISICAL_TOKEN ?? ""}`,
        `--projectId=${environment.INFISICAL_PROJECT_ID ?? ""}`,
      ]
    : [];

  return yield* runCommand({
    command: `${runtime.cwd}/node_modules/.bin/infisical`,
    args: [
      "run",
      "--env=dev",
      ...machineIdentity,
      "--",
      `${runtime.cwd}/node_modules/.bin/bun`,
      `${runtime.cwd}/packages/dev-stack/src/index.ts`,
      "e2e-build",
    ],
    cwd: `${runtime.cwd}/apps/${app}`,
    environment,
  });
});

export const e2eServices = Effect.fn("devStack.e2eServices")(function* (runtime: StackRuntime) {
  const lease = yield* requireLease(runtime);
  const app = yield* selectE2eApp(runtime);
  yield* requireE2eLifecycle(runtime, lease);

  return yield* startE2eProcesses({ runtime, lease, app });
});

export const runE2e = Effect.fn("devStack.runE2e")(function* (
  runtime: StackRuntime,
  args: ReadonlyArray<string>,
) {
  const app = yield* selectE2eApp(runtime);
  const mode = yield* e2eBuildMode(runtime, app);
  const script = runtime.environment.STACK_E2E_SCRIPT ?? "e2e";
  if (
    !["e2e", "e2e:ci", "e2e:ci:combined", "e2e:ci:sharded", "e2e:perf:ci", "e2e:ui"].includes(
      script,
    )
  ) {
    return yield* new StackConfigurationError({ message: `Unsupported E2E script: ${script}` });
  }

  const source = yield* currentStackSource(runtime);

  return yield* Effect.acquireUseRelease(
    leaseStack({
      ownerPid: runtime.pid,
      source,
      stateDirectory: runtime.stateDirectory,
      worktreePath: runtime.cwd,
    }),
    (result) =>
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;

        const startedAt = yield* Clock.currentTimeMillis;
        const tokenPath = `${runtime.stateDirectory}/e2e-${result.lease.slug}-${runtime.pid}-${startedAt}.lock`;
        return yield* Effect.scoped(
          Effect.gen(function* () {
            yield* fileSystem.open(tokenPath, { flag: "wx" });
            const lifecycle = yield* claimE2eLifecycle({
              lease: result.lease,
              runtime,
              tokenPath,
            });
            yield* reclaimE2ePorts(runtime, result.lease).pipe(
              Effect.unless(() => mode === "prepare"),
            );
            const environment = createE2eEnvironment(result.lease, {
              ...runtime.environment,
              REINTERSECT_STACK_E2E_OWNERSHIP_TOKEN: lifecycle.ownershipToken,
            });

            return yield* buildE2eFrontend({ runtime, app, script, environment }).pipe(
              Effect.zipRight(
                runCommand({
                  command: "pnpm",
                  args: ["--filter", `@reintersect/${app}`, script, ...args],
                  cwd: runtime.cwd,
                  environment,
                }).pipe(Effect.unless(() => mode === "prepare")),
              ),
              Effect.ensuring(
                reclaimE2ePorts(runtime, result.lease).pipe(
                  Effect.tapErrorCause((cause) =>
                    Effect.logWarning("Failed to reclaim the leased E2E ports", cause),
                  ),
                  Effect.ignore,
                  Effect.unless(() => mode === "prepare"),
                ),
              ),
              Effect.ensuring(
                teardownE2e(runtime, result.lease).pipe(
                  Effect.unless(() => mode === "prepare"),
                  Effect.orDie,
                ),
              ),
              Effect.ensuring(releaseE2eLifecycle({ lifecycle, runtime }).pipe(Effect.orDie)),
              Effect.tapBoth({
                onFailure: (error) => Console.log(`E2E FAILED (exit ${error.exitCode})`),
                onSuccess: () =>
                  Console.log(mode === "prepare" ? "E2E BUILD PREPARED" : "E2E PASSED"),
              }),
            );
          }).pipe(
            Effect.ensuring(fileSystem.remove(tokenPath, { force: true }).pipe(Effect.orDie)),
          ),
        );
      }),
    (result) =>
      (result.created
        ? releaseStackIfUnused(runtime.stateDirectory, runtime.cwd)
        : Effect.void
      ).pipe(Effect.orDie),
  );
});
