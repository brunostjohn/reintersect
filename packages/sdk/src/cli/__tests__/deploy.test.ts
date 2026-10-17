import type { CliEnvironmentShape } from "#cli/environment";
import type { FakeRoutes, RecordedRequest } from "./fixtures";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option, Redacted } from "effect";
import { deploy } from "#cli/deploy";
import {
  CredentialsLive,
  captureConsole,
  fakeHttpClient,
  memoryFileSystem,
  PathLive,
  PlainOutputLive,
  signedInEnvironment,
  testBundler,
  testPlatform,
} from "./fixtures";

const manifest = (hosting: "reintersect" | "self") => ({
  schemaVersion: 1,
  name: "Launchpad",
  slug: "launchpad",
  hosting,
  ...(hosting === "self" ? { endpoint: { url: "https://launchpad.example.com/reintersect" } } : {}),
  scopes: ["replies:write"],
  egressHosts: [],
  domains: [],
  env: [],
  blocks: [],
  references: [],
  messageActions: [],
  events: [],
});

const VERSION = {
  id: "version_7",
  appId: "app_1",
  number: 7,
  status: "preview",
  target: "preview",
  manifestHash: "hash_7",
  bundleSha: null,
  reconsentRequired: false,
  playgroundUrl: "https://app.reintersect.com/dev/app_1?version=version_7",
  createdAt: "2026-10-05T00:00:00.000Z",
};

const STATE_FILE = "/project/.reintersect/dev/session.json";

const DEV_APP = {
  appId: "app_dev",
  slug: "launchpad-1a2b3c",
  clientId: "rac_dev",
  devInstallId: "install_dev",
  version: { ...VERSION, id: "version_dev", appId: "app_dev", number: 1, playgroundUrl: null },
  playgroundUrl: "https://app.reintersect.com/dev/app_dev",
  created: false,
};

const cachedState = (appId: string) =>
  `${JSON.stringify({
    version: 1,
    baseUrl: "https://api.reintersect.com",
    appId,
    signingSecret: "whsec_cached",
  })}\n`;

const projectFiles = (extra: ReadonlyArray<readonly [string, string]> = []) =>
  new Map([
    ["/project/src/app.ts", "export const app = {}"],
    ["/project/.reintersect/build/app.mjs", "export default {}"],
    ...extra,
  ]);

const devAppRoutes =
  (devApp: Record<string, unknown>): FakeRoutes =>
  ({ method, path }) =>
    method === "PUT" && path === "/v0/apps/dev"
      ? { status: 200, body: devApp }
      : { status: 200, body: VERSION };

interface DeployLayerOptions {
  readonly requests: Array<RecordedRequest>;
  readonly builds: Array<string>;
  readonly inspected: Record<string, unknown>;
  readonly environment?: Partial<CliEnvironmentShape>;
  readonly routes?: FakeRoutes;
  readonly files?: Map<string, string>;
  readonly binaries?: ReadonlyMap<string, Uint8Array>;
}

const deployLayer = ({
  requests,
  builds,
  inspected,
  environment = {},
  routes = () => ({ status: 200, body: VERSION }),
  files = projectFiles(),
  binaries = new Map(),
}: DeployLayerOptions) =>
  Layer.mergeAll(
    fakeHttpClient(requests, routes),
    testPlatform({ importFile: () => Effect.succeed(inspected) }),
    testBundler(builds),
    CredentialsLive,
    PlainOutputLive,
  ).pipe(
    Layer.provideMerge(
      Layer.mergeAll(signedInEnvironment(environment), memoryFileSystem(files, binaries), PathLive),
    ),
  );

const HOSTED = {
  appExport: "app",
  manifest: manifest("reintersect"),
  createHandler: () => () => undefined,
};

const NO_APP_ID = { appId: Option.none() };

const ICON_ASSET_ID = `appIcons/app_1/code/${"a".repeat(64)}.png`;

const PNG_ICON = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

const iconRoutes: FakeRoutes = ({ method, path }) =>
  method === "POST" && path === "/v0/apps/app_1/icons"
    ? { status: 200, body: { assetId: ICON_ASSET_ID } }
    : { status: 200, body: VERSION };

describe("reintersect deploy", () => {
  it.effect("uploads the workerd bundle with the manifest for hosted apps", () => {
    const requests: Array<RecordedRequest> = [];
    const builds: Array<string> = [];
    const lines: Array<string> = [];

    return Effect.gen(function* () {
      yield* deploy({ preview: true, app: Option.none(), entry: Option.none() }).pipe(
        captureConsole(lines),
      );

      const [upload] = requests;

      expect(builds).toStrictEqual([
        "/project/.reintersect/dev/inspect.mjs",
        "/project/.reintersect/build/app.mjs",
      ]);
      expect(upload).toMatchObject({
        method: "POST",
        path: "/v0/apps/app_1/versions",
        authorization: "Bearer rei_test_key",
      });
      expect(upload?.form?.get("target")).toBe("preview");
      expect(upload?.form?.get("compatDate")).toBe("2026-10-01");
      expect(JSON.parse(String(upload?.form?.get("manifest")))).toMatchObject({
        slug: "launchpad",
        hosting: "reintersect",
      });
      expect(upload?.form?.get("bundle")).toBeInstanceOf(Blob);
      expect(lines.join("\n")).toContain("Deployed version 7 of Launchpad to preview");
      expect(lines.join("\n")).toContain(VERSION.playgroundUrl);
      expect(lines.join("\n")).toContain("export const app");
    }).pipe(
      Effect.provide(
        deployLayer({
          requests,
          builds,
          inspected: {
            appExport: "default",
            manifest: manifest("reintersect"),
            createHandler: () => () => undefined,
          },
        }),
      ),
    );
  });

  it.effect("syncs only the manifest for self-hosted apps", () => {
    const requests: Array<RecordedRequest> = [];
    const builds: Array<string> = [];
    const lines: Array<string> = [];

    return Effect.gen(function* () {
      yield* deploy({ preview: false, app: Option.some("app_2"), entry: Option.none() }).pipe(
        captureConsole(lines),
      );

      expect(builds).toStrictEqual(["/project/.reintersect/dev/inspect.mjs"]);
      expect(requests[0]).toMatchObject({
        method: "PUT",
        path: "/v0/apps/app_2/manifest",
        json: { target: "production", manifest: { hosting: "self" } },
      });
      expect(lines.join("\n")).not.toContain("export const app");
    }).pipe(
      Effect.provide(
        deployLayer({
          requests,
          builds,
          inspected: {
            appExport: "app",
            manifest: manifest("self"),
            createHandler: () => () => undefined,
          },
        }),
      ),
    );
  });

  it.effect("names the entry file when it exports no app", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(
        deploy({ preview: false, app: Option.none(), entry: Option.none() }),
      );

      expect(failure).toMatchObject({ _tag: "CliAppExportError", file: "/project/src/app.ts" });
    }).pipe(
      Effect.provide(deployLayer({ requests: [], builds: [], inspected: { appExport: "none" } })),
    ),
  );
});

describe("reintersect deploy --preview without an app id", () => {
  it.effect("creates the member's dev app, caches its signing secret and deploys to it", () => {
    const requests: Array<RecordedRequest> = [];
    const files = projectFiles();

    return Effect.gen(function* () {
      yield* deploy({ preview: true, app: Option.none(), entry: Option.none() }).pipe(
        captureConsole([]),
      );

      const [sync, upload, ...rest] = requests;

      expect(sync).toMatchObject({
        method: "PUT",
        path: "/v0/apps/dev",
        search: "?reveal=signing-secret",
        authorization: "Bearer rei_test_key",
        json: { manifest: { slug: "launchpad", hosting: "reintersect" } },
      });
      expect(upload).toMatchObject({ method: "POST", path: "/v0/apps/app_dev/versions" });
      expect(upload?.form?.get("target")).toBe("preview");
      expect(rest).toStrictEqual([]);
      expect(JSON.parse(files.get(STATE_FILE) ?? "{}")).toStrictEqual({
        version: 1,
        baseUrl: "https://api.reintersect.com",
        appId: "app_dev",
        signingSecret: "whsec_new",
      });
    }).pipe(
      Effect.provide(
        deployLayer({
          requests,
          builds: [],
          inspected: HOSTED,
          environment: NO_APP_ID,
          routes: devAppRoutes({ ...DEV_APP, created: true, signingSecret: "whsec_new" }),
          files,
        }),
      ),
    );
  });

  it.effect("reuses the existing dev app and its cached signing secret", () => {
    const requests: Array<RecordedRequest> = [];
    const files = projectFiles([[STATE_FILE, cachedState("app_dev")]]);

    return Effect.gen(function* () {
      yield* deploy({ preview: true, app: Option.none(), entry: Option.none() }).pipe(
        captureConsole([]),
      );

      expect(
        requests.map(({ method, path, search }) => `${method} ${path}${search}`),
      ).toStrictEqual(["PUT /v0/apps/dev", "POST /v0/apps/app_dev/versions"]);
      expect(files.get(STATE_FILE)).toBe(cachedState("app_dev"));
    }).pipe(
      Effect.provide(
        deployLayer({
          requests,
          builds: [],
          inspected: HOSTED,
          environment: NO_APP_ID,
          routes: devAppRoutes(DEV_APP),
          files,
        }),
      ),
    );
  });

  it.effect("deploys with a brokered credential that never receives the signing secret", () => {
    const requests: Array<RecordedRequest> = [];
    const files = projectFiles();

    return Effect.gen(function* () {
      yield* deploy({ preview: true, app: Option.none(), entry: Option.none() }).pipe(
        captureConsole([]),
      );

      expect(requests.map(({ method, path }) => `${method} ${path}`)).toStrictEqual([
        "PUT /v0/apps/dev",
        "POST /v0/apps/app_dev/versions",
      ]);
      expect(requests.map(({ authorization }) => authorization)).toStrictEqual([
        "Bearer sandbox-placeholder",
        "Bearer sandbox-placeholder",
      ]);
      expect(files.has(STATE_FILE)).toBe(false);
    }).pipe(
      Effect.provide(
        deployLayer({
          requests,
          builds: [],
          inspected: HOSTED,
          environment: { ...NO_APP_ID, apiKey: Option.some(Redacted.make("sandbox-placeholder")) },
          routes: devAppRoutes(DEV_APP),
          files,
        }),
      ),
    );
  });

  it.effect("still asks which app for a deploy token and for production", () => {
    const requests: Array<RecordedRequest> = [];
    const builds: Array<string> = [];

    return Effect.gen(function* () {
      const deployToken = yield* Effect.flip(
        deploy({ preview: true, app: Option.none(), entry: Option.none() }).pipe(
          Effect.provide(
            deployLayer({
              requests,
              builds,
              inspected: HOSTED,
              environment: { ...NO_APP_ID, apiKey: Option.some(Redacted.make("reidep_token")) },
            }),
          ),
        ),
      );
      const production = yield* Effect.flip(
        deploy({ preview: false, app: Option.none(), entry: Option.none() }).pipe(
          Effect.provide(
            deployLayer({ requests, builds, inspected: HOSTED, environment: NO_APP_ID }),
          ),
        ),
      );

      expect(deployToken).toMatchObject({ _tag: "CliAppIdMissingError" });
      expect(production).toMatchObject({ _tag: "CliAppIdMissingError" });
      expect(requests).toStrictEqual([]);
      expect(builds).toStrictEqual([]);
    });
  });

  it.effect("uploads the icon set in code and deploys the version with its asset id", () => {
    const requests: Array<RecordedRequest> = [];
    const builds: Array<string> = [];

    return Effect.gen(function* () {
      yield* deploy({ preview: false, app: Option.none(), entry: Option.none() });

      const [icon, upload] = requests;
      const uploadedIcon = icon?.form?.get("icon");

      expect(requests.map(({ method, path }) => [method, path])).toStrictEqual([
        ["POST", "/v0/apps/app_1/icons"],
        ["POST", "/v0/apps/app_1/versions"],
      ]);
      expect(uploadedIcon).toBeInstanceOf(Blob);
      expect(uploadedIcon instanceof Blob ? uploadedIcon.type : undefined).toBe("image/png");
      expect(JSON.parse(String(upload?.form?.get("manifest")))).toMatchObject({
        icon: ICON_ASSET_ID,
      });
    }).pipe(
      Effect.provide(
        deployLayer({
          requests,
          builds,
          inspected: { ...HOSTED, iconFile: "./assets/icon.png" },
          routes: iconRoutes,
          binaries: new Map([["/project/assets/icon.png", PNG_ICON]]),
        }),
      ),
    );
  });

  it.effect("stops before syncing anything when the icon file is missing or not an image", () => {
    const requests: Array<RecordedRequest> = [];
    const builds: Array<string> = [];

    return Effect.gen(function* () {
      const deployWith = (iconFile: string) =>
        Effect.flip(
          deploy({ preview: true, app: Option.none(), entry: Option.none() }).pipe(
            Effect.provide(
              deployLayer({
                requests,
                builds,
                inspected: { ...HOSTED, iconFile },
                routes: iconRoutes,
                files: projectFiles([["/project/icon.png", "not an image"]]),
              }),
            ),
          ),
        );

      const missing = yield* deployWith("./missing.png");
      const notImage = yield* deployWith("./icon.png");

      expect(missing).toMatchObject({
        _tag: "CliAppIconError",
        file: "missing.png",
        reason: "missing",
      });
      expect(notImage).toMatchObject({ _tag: "CliAppIconError", reason: "unsupported-type" });
      expect(requests).toStrictEqual([]);
    });
  });

  it.effect("syncs the manifest without an icon when the app sets none", () => {
    const requests: Array<RecordedRequest> = [];
    const builds: Array<string> = [];

    return Effect.gen(function* () {
      yield* deploy({ preview: true, app: Option.none(), entry: Option.none() });

      const [upload] = requests;

      expect(requests.map(({ path }) => path)).toStrictEqual(["/v0/apps/app_1/versions"]);
      expect(JSON.parse(String(upload?.form?.get("manifest")))).not.toHaveProperty("icon");
    }).pipe(Effect.provide(deployLayer({ requests, builds, inspected: HOSTED })));
  });
});
