import type { BundleOutcome, BundlerShape } from "#cli/bundler";
import type { CliEnvironmentShape } from "#cli/environment";
import type { NodePlatformShape } from "#cli/nodePlatform";
import {
  FileSystem,
  HttpClient,
  type HttpClientRequest,
  HttpClientResponse,
  Path,
  Error as PlatformError,
  Terminal,
  UrlParams,
} from "@effect/platform";
import { Effect, Layer, Option, Redacted, Stream } from "effect";
import { Bundler } from "#cli/bundler";
import { CliCredentials } from "#cli/credentials";
import { CliEnvironment } from "#cli/environment";
import { CliMissingDependencyError } from "#cli/errors";
import { NodePlatform } from "#cli/nodePlatform";
import { redirectStdoutToStderr } from "#cli/stdoutRedirect";
import { CliOutput } from "#cli/ui/output";
import { plainOutput } from "#cli/ui/plainOutput";

export interface RecordedRequest {
  readonly method: string;
  readonly path: string;
  readonly search: string;
  readonly authorization: string | undefined;
  readonly json: unknown;
  readonly form: FormData | undefined;
}

export interface FakeResponse {
  readonly status: number;
  readonly body: unknown;
}

export type FakeRoutes = (request: RecordedRequest) => FakeResponse;

const textDecoder = new TextDecoder();

const recordOf = (request: HttpClientRequest.HttpClientRequest): RecordedRequest => {
  const url = new URL(request.url);
  const { body } = request;
  const query = UrlParams.toString(request.urlParams);

  return {
    method: request.method,
    path: url.pathname,
    search: query === "" ? url.search : `?${query}`,
    authorization: request.headers.authorization,
    json: body._tag === "Uint8Array" ? JSON.parse(textDecoder.decode(body.body)) : undefined,
    form: body._tag === "FormData" ? body.formData : undefined,
  };
};

export const fakeHttpClient = (requests: Array<RecordedRequest>, routes: FakeRoutes) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      Effect.sync(() => {
        const recorded = recordOf(request);
        const { status, body } = routes(recorded);

        requests.push(recorded);

        return HttpClientResponse.fromWeb(
          request,
          new Response(body === undefined ? null : JSON.stringify(body), {
            status,
            headers: { "content-type": "application/json" },
          }),
        );
      }),
    ),
  );

export const testEnvironment = (overrides: Partial<CliEnvironmentShape> = {}) =>
  Layer.succeed(CliEnvironment, {
    cwd: "/project",
    configHome: "/home/dev/.config",
    baseUrl: Option.none(),
    apiKey: Option.none(),
    appId: Option.none(),
    runtimeRoot: Option.none(),
    ci: false,
    noColor: false,
    ...overrides,
  });

export const signedInEnvironment = (overrides: Partial<CliEnvironmentShape> = {}) =>
  testEnvironment({
    apiKey: Option.some(Redacted.make("rei_test_key")),
    appId: Option.some("app_1"),
    ...overrides,
  });

export const testPlatform = (overrides: Partial<NodePlatformShape> = {}) =>
  Layer.succeed(NodePlatform, {
    argv: [],
    stdinIsTTY: false,
    stdoutIsTTY: false,
    readStdin: Effect.succeed(""),
    hostname: Effect.succeed("devbox"),
    builtinModules: ["fs"],
    importFile: () => Effect.succeed({}),
    importPackage: (name) => Effect.fail(new CliMissingDependencyError({ packageName: name })),
    serve: () => Effect.succeed({ origin: "http://127.0.0.1:4321" }),
    redirectStdout: redirectStdoutToStderr,
    ...overrides,
  });

export const testBundler = (builds: Array<string>, outcomes: ReadonlyArray<BundleOutcome> = []) =>
  Layer.succeed(Bundler, {
    build: (options) => Effect.sync(() => void builds.push(options.outfile)),
    watch: () => Stream.fromIterable(outcomes),
  } satisfies BundlerShape);

const notFound = (path: string) =>
  new PlatformError.SystemError({
    reason: "NotFound",
    module: "FileSystem",
    method: "readFileString",
    pathOrDescriptor: path,
  });

export const memoryFileSystem = (
  files: Map<string, string>,
  binaries: ReadonlyMap<string, Uint8Array> = new Map(),
) =>
  FileSystem.layerNoop({
    exists: (path) => Effect.succeed(files.has(path) || binaries.has(path)),
    readFileString: (path) =>
      Effect.suspend(() => {
        const text = files.get(path);

        return text === undefined ? Effect.fail(notFound(path)) : Effect.succeed(text);
      }),
    readFile: (path) =>
      Effect.succeed(binaries.get(path) ?? new TextEncoder().encode(files.get(path) ?? "")),
    stat: () => Effect.succeed({ size: FileSystem.Size(2048) } as FileSystem.File.Info),
    makeDirectory: () => Effect.void,
    writeFileString: (path, text) => Effect.sync(() => void files.set(path, text)),
    chmod: () => Effect.void,
  });

export const CredentialsLive = CliCredentials.Default;

export const PlainOutputLive = Layer.succeed(CliOutput, plainOutput);

export const PathLive = Path.layer;

export const captureConsole =
  (lines: Array<string>) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(Effect.console, (base) => {
      const record = (...args: ReadonlyArray<unknown>) =>
        Effect.sync(() => void lines.push(args.map(String).join(" ")));

      return Effect.withConsole(effect, { ...base, log: record, error: record });
    });

export const terminalStub = (displayed: Array<string> = []) =>
  Layer.succeed(Terminal.Terminal, {
    columns: Effect.succeed(100),
    rows: Effect.succeed(40),
    isTTY: Effect.succeed(false),
    readInput: Effect.die("not interactive"),
    readLine: Effect.die("not interactive"),
    display: (text) => Effect.sync(() => void displayed.push(text)),
  });
