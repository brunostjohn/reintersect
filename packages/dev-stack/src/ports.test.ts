import { createServer, type Server } from "node:net";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Schedule } from "effect";
import { busyPorts, reclaimPorts, validatePorts } from "#ports";
import { processIsAlive, startCommand } from "#process";

const RECLAIM_TIMEOUT = 30_000;

const READY_SCHEDULE = Schedule.spaced(Duration.millis(50)).pipe(
  Schedule.intersect(Schedule.recurs(200)),
);

const LISTENER_SCRIPT = [
  "const net = require('node:net');",
  "const fs = require('node:fs');",
  "const server = net.createServer();",
  "server.listen({ host: '127.0.0.1', port: 0 }, () => {",
  "  fs.writeFileSync(process.argv[1], String(server.address().port));",
  "});",
].join("\n");

const listenOn = (host: string) =>
  Effect.acquireRelease(
    Effect.async<Server, Error>((resume) => {
      const server = createServer();
      server.once("error", (error) => resume(Effect.fail(error)));
      server.listen({ host, port: 0, exclusive: true }, () => resume(Effect.succeed(server)));
    }),
    (server) =>
      Effect.async<void>((resume) => {
        server.close(() => resume(Effect.void));
      }),
  );

const listenerPort = (server: Server) => {
  const address = server.address();
  if (typeof address === "object" && address !== null) return address.port;
  throw new Error("Listener has no bound port");
};

describe("port probing", () => {
  it.effect("reports no busy ports when everything is free", () =>
    Effect.gen(function* () {
      const released = yield* Effect.scoped(listenOn("127.0.0.1").pipe(Effect.map(listenerPort)));

      expect(yield* busyPorts([released])).toStrictEqual([]);
    }),
  );

  it.scoped("detects a loopback listener", () =>
    Effect.gen(function* () {
      const server = yield* listenOn("127.0.0.1");
      const occupied = listenerPort(server);

      expect(yield* busyPorts([occupied])).toStrictEqual([occupied]);
    }),
  );

  it.scoped("detects a wildcard listener", () =>
    Effect.gen(function* () {
      const server = yield* listenOn("0.0.0.0");
      const occupied = listenerPort(server);

      expect(yield* busyPorts([occupied])).toStrictEqual([occupied]);
    }),
  );

  it.scoped("fails validation with every busy port listed", () =>
    Effect.gen(function* () {
      const first = yield* listenOn("127.0.0.1");
      const second = yield* listenOn("0.0.0.0");
      const firstPort = listenerPort(first);
      const secondPort = listenerPort(second);

      const error = yield* validatePorts([firstPort, secondPort, firstPort + 1]).pipe(Effect.flip);

      expect(error._tag).toBe("StackPortUnavailableError");
      expect(error.message).toContain(String(firstPort));
      expect(error.message).toContain(String(secondPort));
    }),
  );

  it.scopedLive(
    "reclaims a leased port from a listener owned by another process",
    () =>
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;

        const directory = yield* fileSystem.makeTempDirectoryScoped();
        const portFile = `${directory}/port`;
        const listener = yield* startCommand({
          command: "node",
          args: ["-e", LISTENER_SCRIPT, portFile],
          cwd: process.cwd(),
        });
        const port = yield* fileSystem.readFileString(portFile).pipe(
          Effect.map(Number),
          Effect.filterOrFail((value) => Number.isSafeInteger(value) && value > 0),
          Effect.retry({ schedule: READY_SCHEDULE }),
        );

        yield* reclaimPorts({ cwd: process.cwd(), ports: [port] });

        expect(yield* busyPorts([port])).toStrictEqual([]);
        expect(yield* processIsAlive(Number(listener.pid))).toBe(false);
      }).pipe(Effect.provide(BunContext.layer)),
    RECLAIM_TIMEOUT,
  );

  it.scopedLive(
    "refuses to reclaim a port from a listener outside the worktree",
    () =>
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;

        const foreign = yield* fileSystem.makeTempDirectoryScoped();
        const portFile = `${foreign}/port`;
        const listener = yield* startCommand({
          command: "node",
          args: ["-e", LISTENER_SCRIPT, portFile],
          cwd: foreign,
        });
        const port = yield* fileSystem.readFileString(portFile).pipe(
          Effect.map(Number),
          Effect.filterOrFail((value) => Number.isSafeInteger(value) && value > 0),
          Effect.retry({ schedule: READY_SCHEDULE }),
        );

        const error = yield* reclaimPorts({ cwd: process.cwd(), ports: [port] }).pipe(Effect.flip);

        expect(error._tag).toBe("StackPortUnavailableError");
        expect(error.message).toContain(String(port));
        expect(yield* processIsAlive(Number(listener.pid))).toBe(true);
      }).pipe(Effect.provide(BunContext.layer)),
    RECLAIM_TIMEOUT,
  );
});
