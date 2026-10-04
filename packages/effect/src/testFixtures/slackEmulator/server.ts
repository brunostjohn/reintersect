import type { FetchHandler } from "@emulators/core";
import { serve } from "@emulators/core";
import { Effect, Schema } from "effect";

const LOOPBACK = "127.0.0.1";

const BoundAddress = Schema.Struct({ port: Schema.Number });

export const listen = (handle: FetchHandler) =>
  Effect.acquireRelease(
    Effect.async<ReturnType<typeof serve>>((resume) => {
      const server = serve({ fetch: handle, port: 0, hostname: LOOPBACK });

      server.once("listening", () => resume(Effect.succeed(server)));
      server.once("error", (cause) => resume(Effect.die(cause)));
    }),
    (server) =>
      Effect.async<void>((resume) => {
        server.closeAllConnections();
        server.close(() => resume(Effect.void));
      }),
  ).pipe(
    Effect.flatMap((server) => Schema.decodeUnknown(BoundAddress)(server.address())),
    Effect.map(({ port }) => `http://${LOOPBACK}:${port}`),
    Effect.orDie,
  );
