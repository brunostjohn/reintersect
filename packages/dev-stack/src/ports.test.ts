import { createServer, type Server } from "node:net";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { busyPorts, validatePorts } from "#ports";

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
});
