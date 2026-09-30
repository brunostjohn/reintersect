import { Effect } from "effect";
import { createE2eEnvironment, createStackEnvironment } from "#environment";
import {
  createAliasName,
  STACK_ALIAS_SERVICES,
  type StackAliasService,
  sharedPort,
} from "#identity";
import { readCommand, runCommand, runCommandResult } from "#process";
import { findStackLease } from "#registry";
import {
  StackCommandError,
  StackConfigurationError,
  type StackLease,
  type StackRuntime,
} from "#types";

const aliasPorts = (lease: StackLease): Record<StackAliasService, number> => ({
  dashboard: lease.ports.dev.dashboard,
  api: lease.ports.dev.backend,
  zero: lease.ports.dev.zero,
  search: lease.ports.dev.meilisearch,
  inspector: lease.ports.dev.mcp,
  shared: sharedPort(lease.ports.dev),
});

const aliasNames = (lease: StackLease) =>
  STACK_ALIAS_SERVICES.map((service) => createAliasName(service, lease.slug));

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
  const ports = aliasPorts(lease);
  const routes = STACK_ALIAS_SERVICES.map(
    (service) => [createAliasName(service, lease.slug), ports[service]] as const,
  );

  yield* runCommand({
    command: "pnpm",
    args: [
      "exec",
      "portless",
      "proxy",
      "start",
      "--https",
      ...(environment.PORTLESS_LAN === "0" ? [] : ["--lan"]),
      "-p",
      "1355",
    ],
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
      aliasNames(lease),
      (name) => {
        const options = {
          command: "pnpm",
          args: ["exec", "portless", "alias", "--remove", name],
          cwd: runtime.cwd,
          environment: createStackEnvironment(lease, runtime.environment),
        };
        return runCommandResult(options).pipe(
          Effect.flatMap((result) => {
            if (result.exitCode === 0) return Effect.void;
            if (result.exitCode === 1 && result.stderr.includes('Error: No alias found for "')) {
              return Effect.void;
            }
            return new StackCommandError({
              command: [options.command, ...options.args].join(" "),
              exitCode: result.exitCode,
              message: result.stderr.trim() || `Command exited with status ${result.exitCode}`,
            });
          }),
        );
      },
      { discard: true },
    ),
);
