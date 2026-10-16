import type { Server } from "node:http";
import type * as Esbuild from "esbuild";
import type * as Miniflare from "miniflare";
import type { NodeHandler } from "#app/node";
import { createServer } from "node:http";
import { builtinModules } from "node:module";
import { hostname } from "node:os";
import { argv, stdin, stdout } from "node:process";
import { Path } from "@effect/platform";
import { Context, Effect, Layer, Predicate, Ref, type Scope, Stream } from "effect";
import {
  CliAppLoadError,
  CliInputError,
  CliLocalAppError,
  CliMissingDependencyError,
} from "./errors";
import { redirectStdoutToStderr } from "./stdoutRedirect";

export interface LocalServer {
  readonly origin: string;
}

export interface ServeOptions {
  readonly port: number;
  readonly handler: NodeHandler;
}

export interface OptionalPackages {
  readonly esbuild: typeof Esbuild;
  readonly miniflare: typeof Miniflare;
}

export interface NodePlatformShape {
  readonly argv: ReadonlyArray<string>;
  readonly stdinIsTTY: boolean;
  readonly stdoutIsTTY: boolean;
  readonly readStdin: Effect.Effect<string, CliInputError>;
  readonly hostname: Effect.Effect<string>;
  readonly builtinModules: ReadonlyArray<string>;
  readonly importFile: (file: string) => Effect.Effect<unknown, CliAppLoadError>;
  readonly importPackage: <Name extends keyof OptionalPackages>(
    name: Name,
  ) => Effect.Effect<OptionalPackages[Name], CliMissingDependencyError>;
  readonly redirectStdout: Effect.Effect<void, never, Scope.Scope>;
  readonly serve: (
    options: ServeOptions,
  ) => Effect.Effect<LocalServer, CliLocalAppError, Scope.Scope>;
}

export class NodePlatform extends Context.Tag("@reintersect/sdk/cli/NodePlatform")<
  NodePlatform,
  NodePlatformShape
>() {}

const OPTIONAL_PACKAGES: {
  readonly [Name in keyof OptionalPackages]: () => Promise<OptionalPackages[Name]>;
} = {
  esbuild: () => import("esbuild"),
  miniflare: () => import("miniflare"),
};

const describeCause = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

const textEncoder = new TextEncoder();

const readStdin = Stream.fromAsyncIterable(
  stdin,
  (cause) => new CliInputError({ detail: describeCause(cause) }),
).pipe(
  Stream.map((chunk: Uint8Array | string) =>
    Predicate.isString(chunk) ? textEncoder.encode(chunk) : chunk,
  ),
  Stream.decodeText(),
  Stream.mkString,
);

interface StartedServer extends LocalServer {
  readonly server: Server;
}

const listen = ({ port, handler }: ServeOptions) =>
  Effect.async<StartedServer, CliLocalAppError>((resume) => {
    const server = createServer(handler);

    server.once("error", (error) =>
      resume(Effect.fail(new CliLocalAppError({ detail: error.message }))),
    );
    server.listen(port, "127.0.0.1", () => {
      const address = server.address();
      const boundPort = Predicate.isRecord(address) ? address.port : port;

      resume(Effect.succeed({ server, origin: `http://127.0.0.1:${boundPort}` }));
    });
  });

export const NodePlatformLive = Layer.effect(
  NodePlatform,
  Effect.gen(function* () {
    const path = yield* Path.Path;

    const imports = yield* Ref.make(0);

    return {
      argv,
      stdinIsTTY: stdin.isTTY === true,
      stdoutIsTTY: stdout.isTTY === true,
      readStdin,
      hostname: Effect.sync(hostname),
      builtinModules,
      importFile: (file) =>
        Effect.gen(function* () {
          const url = yield* path.toFileUrl(file).pipe(Effect.orDie);
          const version = yield* Ref.updateAndGet(imports, (count) => count + 1);

          return yield* Effect.tryPromise({
            try: (): Promise<unknown> => import(`${url.href}?v=${version}`),
            catch: (cause) => new CliAppLoadError({ file, detail: describeCause(cause) }),
          });
        }),
      importPackage: (name) =>
        Effect.tryPromise({
          try: OPTIONAL_PACKAGES[name],
          catch: () => new CliMissingDependencyError({ packageName: name }),
        }),
      redirectStdout: redirectStdoutToStderr,
      serve: (options) =>
        Effect.acquireRelease(listen(options), ({ server }) =>
          Effect.async<void>((resume) => {
            server.close(() => resume(Effect.void));
            server.closeAllConnections();
          }),
        ).pipe(Effect.map(({ origin }) => ({ origin }))),
    } satisfies NodePlatformShape;
  }),
);
