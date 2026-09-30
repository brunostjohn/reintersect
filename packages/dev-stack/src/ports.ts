import { createServer } from "node:net";
import { Array, Console, Effect, Order } from "effect";
import { memoPort, previewPort, sharedPort } from "#identity";
import { terminateProcess } from "#managed-process";
import { readCommand } from "#process";
import { type StackPorts, StackPortUnavailableError } from "#types";

const RECLAIM_ATTEMPTS = 3;

const DELETED_SUFFIX = / \(deleted\)$/u;

const probeHosts = ["127.0.0.1", "0.0.0.0"];

const checkPort = (host: string, port: number) =>
  Effect.async<void, StackPortUnavailableError>((resume) => {
    const server = createServer();
    const fail = (error: Error) =>
      resume(
        Effect.fail(
          new StackPortUnavailableError({
            port,
            message: `Unable to lease port ${port}: ${error.message}`,
          }),
        ),
      );

    server.once("error", fail);
    server.listen({ host, port, exclusive: true }, () => {
      server.removeListener("error", fail);
      server.close((error) => {
        if (error) fail(error);
        else resume(Effect.void);
      });
    });

    return Effect.sync(() => server.close());
  });

const checkPortOnAllHosts = (port: number) =>
  Effect.forEach(probeHosts, (host) => checkPort(host, port), { discard: true });

export const busyPorts = Effect.fn("devStack.busyPorts")((ports: ReadonlyArray<number>) =>
  Effect.partition(ports, (port) => checkPortOnAllHosts(port).pipe(Effect.mapError(() => port)), {
    concurrency: 8,
  }).pipe(Effect.map(([busy]) => Array.sort(Array.dedupe(busy), Order.number))),
);

export const stackPortList = (ports: StackPorts) => [
  ...Object.values(ports.dev),
  memoPort(ports.dev),
  previewPort(ports.dev),
  sharedPort(ports.dev),
  ...Object.values(ports.e2e),
  memoPort(ports.e2e),
  previewPort(ports.e2e),
  sharedPort(ports.e2e),
];

export const validatePorts = Effect.fn("devStack.validatePorts")((ports: ReadonlyArray<number>) =>
  busyPorts(ports).pipe(
    Effect.flatMap(
      Array.match({
        onEmpty: () => Effect.void,
        onNonEmpty: (busy) =>
          new StackPortUnavailableError({
            port: busy[0],
            message: `Ports unavailable: ${busy.join(", ")}`,
          }),
      }),
    ),
  ),
);

export const validateStackPorts = (ports: StackPorts) => validatePorts(stackPortList(ports));

const portListenerPids = Effect.fn("devStack.portListenerPids")((cwd: string, port: number) =>
  readCommand({
    command: "lsof",
    args: ["-t", "-nP", `-iTCP:${port}`, "-sTCP:LISTEN"],
    cwd,
  }).pipe(
    Effect.map((output) =>
      output.split("\n").filter(Boolean).map(Number).filter(Number.isSafeInteger),
    ),
    Effect.catchTag("StackCommandError", () => Effect.succeed<ReadonlyArray<number>>([])),
  ),
);

const processIsInWorktree = Effect.fn("devStack.processIsInWorktree")((cwd: string, pid: number) =>
  readCommand({
    command: "lsof",
    args: ["-a", "-p", String(pid), "-d", "cwd", "-Fn"],
    cwd,
  }).pipe(
    Effect.map((output) =>
      output
        .split("\n")
        .flatMap((entry) =>
          entry.startsWith("n") ? [entry.slice(1).replace(DELETED_SUFFIX, "")] : [],
        )
        .some((directory) => directory === cwd || directory.startsWith(`${cwd}/`)),
    ),
    Effect.catchTag("StackCommandError", () => Effect.succeed(false)),
  ),
);

interface ReclaimPortsOptions {
  readonly cwd: string;
  readonly ports: ReadonlyArray<number>;
}

const reclaimBusyPorts = Effect.fn("devStack.reclaimBusyPorts")(function* (
  options: ReclaimPortsOptions,
) {
  const busy = yield* busyPorts(options.ports);
  if (busy.length === 0) return;

  const holders = yield* Effect.forEach(busy, (port) => portListenerPids(options.cwd, port));
  const pids = Array.dedupe(holders.flat());
  const owned = yield* Effect.filter(pids, (pid) => processIsInWorktree(options.cwd, pid));

  yield* Console.log(
    `Reclaiming leased ports ${busy.join(", ")} from ${owned.join(", ") || "no worktree-owned listener"}`,
  );
  yield* Effect.forEach(owned, terminateProcess, { discard: true });

  return yield* busyPorts(busy).pipe(
    Effect.flatMap(
      Array.match({
        onEmpty: () => Effect.void,
        onNonEmpty: (remaining) =>
          new StackPortUnavailableError({
            port: remaining[0],
            message: `Unable to reclaim leased ports ${remaining.join(", ")} held by ${pids.join(", ") || "an unidentified listener"} outside this worktree`,
          }),
      }),
    ),
  );
});

export const reclaimPorts = Effect.fn("devStack.reclaimPorts")((options: ReclaimPortsOptions) =>
  reclaimBusyPorts(options).pipe(Effect.retry({ times: RECLAIM_ATTEMPTS - 1 })),
);
