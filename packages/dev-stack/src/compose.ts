import { Effect } from "effect";
import { createE2eEnvironment, createStackEnvironment } from "#environment";
import { readCommand, runCommand } from "#process";
import { findStackLease } from "#registry";
import { StackConfigurationError, type StackLease, type StackRuntime } from "#types";

const aliasNames = (lease: StackLease) => ({
  dashboard: `dashboard.${lease.slug}.reintersect`,
  api: `api.${lease.slug}.reintersect`,
  zero: `zero.${lease.slug}.reintersect`,
  search: `search.${lease.slug}.reintersect`,
});

export const requireLease = Effect.fn("devStack.requireLease")((runtime: StackRuntime) =>
  findStackLease(runtime.stateDirectory, runtime.cwd).pipe(
    Effect.flatMap((lease) =>
      lease
        ? Effect.succeed(lease)
        : new StackConfigurationError({
            message: "No stack is allocated for this worktree. Run pnpm stack up first.",
          }),
    ),
  ),
);

export const compose = Effect.fn("devStack.compose")(
  (runtime: StackRuntime, lease: StackLease, args: ReadonlyArray<string>, e2e = false) =>
    runCommand({
      command: "docker",
      args: [
        "compose",
        "--project-name",
        e2e ? lease.e2eProjectName : lease.projectName,
        "--file",
        e2e ? "compose.test.yml" : "compose.yml",
        ...args,
      ],
      cwd: runtime.cwd,
      environment: e2e
        ? createE2eEnvironment(lease, runtime.environment)
        : createStackEnvironment(lease, runtime.environment),
    }),
);

export const readCompose = Effect.fn("devStack.readCompose")(
  (runtime: StackRuntime, lease: StackLease, args: ReadonlyArray<string>) =>
    readCommand({
      command: "docker",
      args: ["compose", "--project-name", lease.projectName, "--file", "compose.yml", ...args],
      cwd: runtime.cwd,
      environment: createStackEnvironment(lease, runtime.environment),
    }),
);

export const waitFor = Effect.fn("devStack.waitFor")(
  (runtime: StackRuntime, lease: StackLease, targets: ReadonlyArray<string>, e2e = false) =>
    runCommand({
      command: "pnpm",
      args: ["exec", "wait-on", "--timeout", "120000", ...targets],
      cwd: runtime.cwd,
      environment: e2e
        ? createE2eEnvironment(lease, runtime.environment)
        : createStackEnvironment(lease, runtime.environment),
    }),
);

export const registerAliases = Effect.fn("devStack.registerAliases")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  const environment = createStackEnvironment(lease, runtime.environment);
  const aliases = aliasNames(lease);
  const routes = [
    [aliases.dashboard, lease.ports.dev.dashboard],
    [aliases.api, lease.ports.dev.backend],
    [aliases.zero, lease.ports.dev.zero],
    [aliases.search, lease.ports.dev.meilisearch],
  ] as const;

  yield* runCommand({
    command: "pnpm",
    args: ["exec", "portless", "proxy", "start", "--https", "-p", "1355", "--tld", "localhost"],
    cwd: runtime.cwd,
    environment,
  });
  yield* Effect.forEach(
    routes,
    ([name, port]) =>
      runCommand({
        command: "pnpm",
        args: ["exec", "portless", "alias", name, String(port), "--force"],
        cwd: runtime.cwd,
        environment,
      }),
    { discard: true },
  );
});

export const unregisterAliases = Effect.fn("devStack.unregisterAliases")(
  (runtime: StackRuntime, lease: StackLease) =>
    Effect.forEach(
      Object.values(aliasNames(lease)),
      (name) =>
        runCommand({
          command: "pnpm",
          args: ["exec", "portless", "alias", "--remove", name],
          cwd: runtime.cwd,
          environment: createStackEnvironment(lease, runtime.environment),
        }),
      { discard: true },
    ),
);
