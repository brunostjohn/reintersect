import { createServer } from "node:net";
import { Array, Effect, Order } from "effect";
import { type StackPorts, StackPortUnavailableError } from "#types";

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
  ...Object.values(ports.e2e),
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
