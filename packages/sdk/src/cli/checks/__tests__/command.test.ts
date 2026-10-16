import type { FakeRoutes, RecordedRequest } from "#cli/__tests__/fixtures";
import type { CliEnvironmentShape } from "#cli/environment";
import { FileSystem } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { createReintersectApp, manifestOf } from "@reintersect/sdk/app";
import { Effect, Layer, Option, Schema } from "effect";
import { vi } from "vitest";
import {
  CredentialsLive,
  fakeHttpClient,
  PathLive,
  signedInEnvironment,
  terminalStub,
  testBundler,
  testPlatform,
} from "#cli/__tests__/fixtures";
import { CliCheckServicesLive, runCli } from "#cli/main";
import { RelaySockets } from "#cli/relaySocket";
import { jsonOutput } from "#cli/ui/jsonOutput";
import { CliOutput } from "#cli/ui/output";
import { WorkerRuntime } from "#cli/workerRuntime";
import { Chatty, goodApp } from "./fixtures";

const PROJECT_FILES = new Map([
  ["/project/src/app.ts", "export const app = createReintersectApp({ name: 'Reviews' });"],
  [
    "/project/src/blocks.tsx",
    'export const Poll = defineBlock({\n  type: "poll",\n  props: z.object({}),\n});',
  ],
  ["/project/src/reply.tsx", 'export const reply = () => (\n  <Poll question="Ship it?" />\n);'],
]);

const FINDING_KEYS = [
  "severity",
  "code",
  "message",
  "file",
  "line",
  "column",
  "endLine",
  "endColumn",
  "hint",
];

const VERSION = {
  id: "version_7",
  appId: "app_1",
  number: 7,
  status: "published",
  target: "production",
  manifestHash: "hash_7",
  bundleSha: null,
  reconsentRequired: true,
  playgroundUrl: null,
  createdAt: "2026-10-05T00:00:00.000Z",
};

const childrenOf = (files: ReadonlyMap<string, string>, directory: string) => [
  ...new Set(
    [...files.keys()]
      .filter((file) => file.startsWith(`${directory}/`))
      .map((file) => file.slice(directory.length + 1).split("/")[0] ?? ""),
  ),
];

const projectFileSystem = (files: ReadonlyMap<string, string>) =>
  FileSystem.layerNoop({
    exists: (path) => Effect.succeed(files.has(path)),
    readFileString: (path) => Effect.succeed(files.get(path) ?? ""),
    readFile: () => Effect.succeed(new Uint8Array()),
    readDirectory: (path) => Effect.succeed(childrenOf(files, path)),
    stat: (path) =>
      Effect.succeed({
        type: files.has(path) ? "File" : "Directory",
        size: FileSystem.Size(64),
      } as FileSystem.File.Info),
  });

interface Streams {
  readonly stdout: Array<string>;
  readonly stderr: Array<string>;
}

const captureStreams =
  ({ stderr, stdout }: Streams) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(Effect.console, (base) =>
      Effect.withConsole(effect, {
        ...base,
        log: (...args: ReadonlyArray<unknown>) =>
          Effect.sync(() => void stdout.push(args.map(String).join(" "))),
        error: (...args: ReadonlyArray<unknown>) =>
          Effect.sync(() => void stderr.push(args.map(String).join(" "))),
      }),
    );

interface JsonCliOptions {
  readonly argv: ReadonlyArray<string>;
  readonly loaded: unknown;
  readonly routes: FakeRoutes;
  readonly files?: ReadonlyMap<string, string>;
  readonly requests?: Array<RecordedRequest>;
  readonly onImport?: () => void;
  readonly environment?: Partial<CliEnvironmentShape>;
}

const jsonCli = ({
  argv,
  files = PROJECT_FILES,
  loaded,
  routes,
  requests = [],
  onImport = () => undefined,
  environment = {},
}: JsonCliOptions) =>
  CliCheckServicesLive.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        fakeHttpClient(requests, routes),
        testPlatform({
          argv: ["node", "reintersect", ...argv],
          importFile: () =>
            Effect.sync(() => {
              onImport();

              return loaded;
            }),
        }),
        testBundler([]),
        Layer.succeed(WorkerRuntime, { start: () => Effect.die("not used") }),
        Layer.succeed(RelaySockets, {
          ensureSupported: Effect.void,
          open: () => Effect.die("not used"),
        }),
        terminalStub(),
        CredentialsLive,
        Layer.succeed(CliOutput, jsonOutput),
      ),
    ),
    Layer.provideMerge(
      Layer.mergeAll(signedInEnvironment(environment), projectFileSystem(files), PathLive),
    ),
  );

const unavailable: FakeRoutes = () => ({ status: 503, body: { message: "down" } });

const nodeProcess = Reflect.get(globalThis, "process");

interface ProcessOutput {
  readonly leaked: Array<string>;
  readonly redirected: Array<string>;
}

const spyOnProcessOutput = ({ leaked, redirected }: ProcessOutput) =>
  Effect.acquireRelease(
    Effect.sync(() => [
      vi.spyOn(nodeProcess.stdout, "write").mockImplementation((chunk: unknown) => {
        leaked.push(String(chunk));

        return true;
      }),
      vi.spyOn(console, "log").mockImplementation((...args: Array<unknown>) => {
        leaked.push(args.join(" "));
      }),
      vi.spyOn(nodeProcess.stderr, "write").mockImplementation((chunk: unknown) => {
        redirected.push(String(chunk));

        return true;
      }),
      vi.spyOn(console, "error").mockImplementation((...args: Array<unknown>) => {
        redirected.push(args.join(" "));
      }),
    ]),
    (spies) =>
      Effect.sync(() => {
        for (const spy of spies) spy.mockRestore();
      }),
  );

describe("reintersect check --json", () => {
  it.effect("prints only the findings object on stdout and exits 1 on errors", () => {
    const streams: Streams = { stdout: [], stderr: [] };

    return Effect.gen(function* () {
      const code = yield* runCli.pipe(captureStreams(streams));
      const [line, ...rest] = streams.stdout;
      const report = JSON.parse(line ?? "null");

      expect(code).toBe(1);
      expect(rest).toStrictEqual([]);
      expect(Object.keys(report)).toStrictEqual(["findings"]);
      expect(
        report.findings.every((finding: Record<string, unknown>) =>
          Object.keys(finding).every((key) => FINDING_KEYS.includes(key)),
        ),
      ).toBe(true);
      expect(report.findings).toContainEqual(
        expect.objectContaining({
          severity: "error",
          code: "jsx-block-unregistered",
          file: "src/reply.tsx",
          line: 2,
          column: 3,
          endLine: 2,
          endColumn: 7,
        }),
      );
      expect(report.findings).toContainEqual(
        expect.objectContaining({ severity: "info", code: "access-not-compared" }),
      );
      expect(streams.stderr.join("\n")).toContain("reintersect check found 1 error");
    }).pipe(
      Effect.provide(
        jsonCli({
          argv: ["check", "--json"],
          loaded: {
            appExport: "app",
            app: goodApp,
            manifest: { ok: true, value: manifestOf(goodApp) },
          },
          routes: unavailable,
        }),
      ),
    );
  });

  it.effect("exits 0 when the app only has warnings or notes", () => {
    const streams: Streams = { stdout: [], stderr: [] };

    return Effect.gen(function* () {
      const code = yield* runCli.pipe(captureStreams(streams));

      expect(code).toBe(0);
      expect(JSON.parse(streams.stdout[0] ?? "null").findings).toStrictEqual([
        expect.objectContaining({
          code: "default-export",
          severity: "warning",
          file: "src/app.ts",
        }),
        expect.objectContaining({ code: "access-not-compared", severity: "info" }),
      ]);
    }).pipe(
      Effect.provide(
        jsonCli({
          argv: ["check", "--json", "--entry", "src/app.ts"],
          loaded: {
            appExport: "default",
            app: goodApp,
            manifest: { ok: true, value: manifestOf(goodApp) },
          },
          routes: unavailable,
          files: new Map([["/project/src/app.ts", "export default app;"]]),
        }),
      ),
    );
  });
});

describe("reintersect check --json while signed in", () => {
  const published = Schema.encodeSync(ReintersectAppManifestSchema)(manifestOf(goodApp));

  const signedInRoutes: FakeRoutes = ({ method, path }) =>
    method === "POST" && path === "/v0/apps/check/trees"
      ? {
          status: 200,
          body: {
            results: [
              { key: "0", issues: [] },
              { key: "1", issues: [] },
            ],
          },
        }
      : {
          status: 200,
          body: {
            version: { id: "version_7", number: 7, createdAt: "2026-10-05T00:00:00.000Z" },
            manifest: published,
          },
        };

  it.effect("runs the full validator and the access comparison against the API", () => {
    const streams: Streams = { stdout: [], stderr: [] };
    const requests: Array<RecordedRequest> = [];

    return Effect.gen(function* () {
      const code = yield* runCli.pipe(captureStreams(streams));

      expect(code).toBe(0);
      expect(streams.stdout.map((line) => JSON.parse(line))).toStrictEqual([{ findings: [] }]);
      expect(requests.map(({ method, path, search }) => `${method} ${path}${search}`)).toEqual([
        "POST /v0/apps/check/trees",
        "GET /v0/apps/app_1/manifest?target=production",
      ]);
    }).pipe(
      Effect.provide(
        jsonCli({
          argv: ["check", "--json"],
          loaded: {
            appExport: "app",
            app: goodApp,
            manifest: { ok: true, value: manifestOf(goodApp) },
          },
          routes: signedInRoutes,
          requests,
          files: new Map([["/project/src/app.ts", "export const app = reviews;"]]),
        }),
      ),
    );
  });

  it.scoped("moves the app's own output from stdout to stderr", () => {
    const streams: Streams = { stdout: [], stderr: [] };
    const leaked: Array<string> = [];
    const redirected: Array<string> = [];
    const chattyApp = createReintersectApp({ name: "Chatty", slug: "chatty" }).addBlock(Chatty);

    return Effect.gen(function* () {
      yield* spyOnProcessOutput({ leaked, redirected });

      const code = yield* runCli.pipe(captureStreams(streams));

      expect(code).toBe(0);
      expect(streams.stdout).toHaveLength(1);
      expect(JSON.parse(streams.stdout[0] ?? "null")).toStrictEqual({ findings: [] });
      expect(leaked).toStrictEqual([]);
      expect(redirected).toEqual(
        expect.arrayContaining([
          "import noise",
          "raw import noise\n",
          "render noise",
          "raw render noise\n",
        ]),
      );
    }).pipe(
      Effect.provide(
        jsonCli({
          argv: ["check", "--json"],
          loaded: {
            appExport: "app",
            app: chattyApp,
            manifest: { ok: true, value: manifestOf(chattyApp) },
          },
          routes: signedInRoutes,
          files: new Map([["/project/src/app.ts", "export const app = chatty;"]]),
          onImport: () => {
            console.log("import noise");
            nodeProcess.stdout.write("raw import noise\n");
          },
        }),
      ),
    );
  });
});

describe("reintersect deploy --json", () => {
  const inspected = {
    appExport: "app",
    manifest: manifestOf(goodApp),
    createHandler: () => () => undefined,
  };

  it.effect("prints the encoded version", () => {
    const streams: Streams = { stdout: [], stderr: [] };

    return Effect.gen(function* () {
      const code = yield* runCli.pipe(captureStreams(streams));

      expect(code).toBe(0);
      expect(streams.stdout.map((line) => JSON.parse(line))).toStrictEqual([{ version: VERSION }]);
    }).pipe(
      Effect.provide(
        jsonCli({
          argv: ["deploy", "--json"],
          loaded: inspected,
          routes: () => ({ status: 200, body: VERSION }),
        }),
      ),
    );
  });

  it.effect("prints only the version for a preview of the member's dev app", () => {
    const streams: Streams = { stdout: [], stderr: [] };
    const requests: Array<RecordedRequest> = [];

    return Effect.gen(function* () {
      const code = yield* runCli.pipe(captureStreams(streams));

      expect(code).toBe(0);
      expect(requests.map(({ method, path }) => `${method} ${path}`)).toStrictEqual([
        "PUT /v0/apps/dev",
        "POST /v0/apps/app_dev/versions",
      ]);
      expect(streams.stdout.map((line) => JSON.parse(line))).toStrictEqual([{ version: VERSION }]);
    }).pipe(
      Effect.provide(
        jsonCli({
          argv: ["deploy", "--preview", "--json"],
          loaded: inspected,
          requests,
          environment: { appId: Option.none() },
          routes: ({ path }) =>
            path === "/v0/apps/dev"
              ? {
                  status: 200,
                  body: {
                    appId: "app_dev",
                    slug: "reviews-1a2b3c",
                    clientId: "rac_dev",
                    devInstallId: "install_dev",
                    version: { ...VERSION, id: "version_dev", appId: "app_dev" },
                    playgroundUrl: "https://app.reintersect.com/dev/app_dev",
                    created: true,
                  },
                }
              : { status: 200, body: VERSION },
        }),
      ),
    );
  });

  it.scoped("moves the app's import output from stdout to stderr", () => {
    const streams: Streams = { stdout: [], stderr: [] };
    const output: ProcessOutput = { leaked: [], redirected: [] };

    return Effect.gen(function* () {
      yield* spyOnProcessOutput(output);

      const code = yield* runCli.pipe(captureStreams(streams));

      expect(code).toBe(0);
      expect(streams.stdout.map((line) => JSON.parse(line))).toStrictEqual([{ version: VERSION }]);
      expect(output.leaked).toStrictEqual([]);
      expect(output.redirected).toEqual(
        expect.arrayContaining(["import noise", "raw import noise\n"]),
      );
    }).pipe(
      Effect.provide(
        jsonCli({
          argv: ["deploy", "--json"],
          loaded: inspected,
          routes: () => ({ status: 200, body: VERSION }),
          onImport: () => {
            console.log("import noise");
            nodeProcess.stdout.write("raw import noise\n");
          },
        }),
      ),
    );
  });

  it.effect("keeps the API error tag verbatim", () => {
    const streams: Streams = { stdout: [], stderr: [] };

    return Effect.gen(function* () {
      const code = yield* runCli.pipe(captureStreams(streams));

      expect(code).toBe(1);
      expect(streams.stdout.map((line) => JSON.parse(line))).toStrictEqual([
        {
          error: {
            tag: "ReintersectAppDeployTargetForbiddenError",
            message: "Pull request tokens can only deploy previews.",
          },
        },
      ]);
    }).pipe(
      Effect.provide(
        jsonCli({
          argv: ["deploy", "--json"],
          loaded: inspected,
          routes: () => ({
            status: 403,
            body: {
              _tag: "ReintersectAppDeployTargetForbiddenError",
              message: "Pull request tokens can only deploy previews.",
              path: [],
            },
          }),
        }),
      ),
    );
  });
});
