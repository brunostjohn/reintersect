import { createServer } from "node:net";
import { Effect } from "effect";
import { type StackPorts, StackPortUnavailableError } from "#types";

const checkPort = (port: number) =>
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
    server.listen({ host: "127.0.0.1", port, exclusive: true }, () => {
      server.removeListener("error", fail);
      server.close((error) => {
        if (error) fail(error);
        else resume(Effect.void);
      });
    });

    return Effect.sync(() => server.close());
  });

export const validateStackPorts = (ports: StackPorts) =>
  Effect.forEach([...Object.values(ports.dev), ...Object.values(ports.e2e)], checkPort, {
    concurrency: 8,
    discard: true,
  });
