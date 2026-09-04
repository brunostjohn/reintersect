import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { codingCacheProxyUrl } from "@reintersect/effect/utils";
import { ConfigProvider, Effect } from "effect";
import { CodingWorkspaceCache, safeArchiveListing } from "./codingWorkspaceCache";

const cacheConfigurationProvider = ConfigProvider.fromMap(
  new Map([
    ["CODING_CACHE_R2_ENDPOINT", "https://example.r2.cloudflarestorage.com"],
    ["CODING_CACHE_R2_BUCKET_NAME", "cache-bucket"],
    ["APP_ENV", "production"],
    ["APP_STAGE", "dev"],
  ]),
);

const sandboxRecorder = () => {
  const calls: Array<{
    readonly args?: ReadonlyArray<string>;
    readonly command: string;
    readonly environment?: Readonly<Record<string, string>>;
    readonly sudo?: boolean;
  }> = [];
  const result = (exitCode: number) =>
    Effect.succeed({
      commandId: `command-${calls.length}`,
      exitCode,
      output: "",
      stderr: "",
      stdout: "",
    });
  const mountCommand = {
    id: "mount-s3",
    status: "running",
    getLogs: Effect.succeed({ output: "", stderr: "", stdout: "" }),
    stop: Effect.void,
    transferToBackground: Effect.void,
  };
  const sandbox = {
    executeCommand: (options: (typeof calls)[number]) => {
      calls.push(options);
      return result(0);
    },
    runCommand: (options: (typeof calls)[number]) => {
      calls.push(options);
      if (options.command !== "mountpoint") return result(0);

      const mountpointChecks = calls.filter(({ command }) => command === "mountpoint").length;
      return result(mountpointChecks === 1 ? 1 : 0);
    },
    startCommand: (options: (typeof calls)[number]) => {
      calls.push(options);
      return Effect.succeed(mountCommand);
    },
    getCommand: () => Effect.succeed(mountCommand),
  } as unknown as VercelSandboxInstance;

  return { calls, sandbox };
};

describe("coding workspace cache archives", () => {
  it.effect("mounts the workspace namespace unsigned through the proxied endpoint", () => {
    const { calls, sandbox } = sandboxRecorder();

    return Effect.gen(function* () {
      const cache = yield* CodingWorkspaceCache;
      yield* cache.restore(
        {
          repositoryId: "repository-1",
          repositoryPath: "/vercel/sandbox/repositories/example",
          sandbox,
          workspaceId: "workspace-1",
        },
        [{ name: "pnpm", paths: ["node_modules/.pnpm"] }],
      );

      const mount = calls.find(({ command }) => command === "mount-s3");

      expect(mount?.args?.find((argument) => /^v1\/[a-f0-9]{32}\/$/.test(argument))).toBeDefined();
      expect(mount?.args).toContain("--no-sign-request");
      expect(mount?.args).toContain("--force-path-style");
      expect(mount?.args).toContain("https://example.r2.cloudflarestorage.com");
      expect(mount?.args).toContain("--allow-overwrite");
      expect(mount?.args).toContain("--allow-delete");
      expect(mount?.args).toContain("--allow-other");
      expect(mount?.environment).toBeUndefined();
      expect(mount?.sudo).toBe(true);
    }).pipe(
      Effect.provide(CodingWorkspaceCache.Default),
      Effect.scoped,
      Effect.withConfigProvider(cacheConfigurationProvider),
    );
  });

  it.effect("routes the cache endpoint through the signing proxy in the network policy", () =>
    Effect.gen(function* () {
      const cache = yield* CodingWorkspaceCache;

      expect(cache.networkPolicy).toEqual({
        allow: {
          "example.r2.cloudflarestorage.com": [{ forwardURL: codingCacheProxyUrl }],
          "*": [],
        },
      });
    }).pipe(
      Effect.provide(CodingWorkspaceCache.Default),
      Effect.scoped,
      Effect.withConfigProvider(cacheConfigurationProvider),
    ),
  );

  it.effect("routes local development storage through an explicit tunnel", () => {
    const provider = ConfigProvider.fromMap(
      new Map([
        ["APP_ENV", "development"],
        ["APP_STAGE", "local-dev"],
        ["CODING_SANDBOX_STORAGE_PROXY_URL", "https://example.ngrok.app/coding-cache-proxy"],
        ["CODING_CACHE_R2_ENDPOINT", "https://example.r2.cloudflarestorage.com"],
        ["CODING_CACHE_R2_BUCKET_NAME", "cache-bucket"],
      ]),
    );

    return Effect.gen(function* () {
      const cache = yield* CodingWorkspaceCache;

      expect(cache.networkPolicy).toEqual({
        allow: {
          "example.r2.cloudflarestorage.com": [
            { forwardURL: "https://example.ngrok.app/coding-cache-proxy" },
          ],
          "*": [],
        },
      });
    }).pipe(
      Effect.provide(CodingWorkspaceCache.Default),
      Effect.scoped,
      Effect.withConfigProvider(provider),
    );
  });

  it.effect("routes attachment storage through the proxy without a coding cache", () => {
    const provider = ConfigProvider.fromMap(
      new Map([
        ["APP_ENV", "production"],
        ["APP_STAGE", "dev"],
        ["AGENT_ATTACHMENTS_R2_ENDPOINT", "https://attachments.r2.cloudflarestorage.com"],
        ["AGENT_ATTACHMENTS_R2_BUCKET_NAME", "attachment-bucket"],
      ]),
    );

    return Effect.gen(function* () {
      const cache = yield* CodingWorkspaceCache;

      expect(cache.networkPolicy).toEqual({
        allow: {
          "attachments.r2.cloudflarestorage.com": [{ forwardURL: codingCacheProxyUrl }],
          "*": [],
        },
      });
    }).pipe(
      Effect.provide(CodingWorkspaceCache.Default),
      Effect.scoped,
      Effect.withConfigProvider(provider),
    );
  });

  it.effect(
    "injects direct credentials only through the sandbox environment in development",
    () => {
      const { calls, sandbox } = sandboxRecorder();
      const provider = ConfigProvider.fromMap(
        new Map([
          ["APP_ENV", "development"],
          ["APP_STAGE", "local-dev"],
          ["CODING_CACHE_R2_ENDPOINT", "https://example.r2.cloudflarestorage.com"],
          ["CODING_CACHE_R2_BUCKET_NAME", "cache-bucket"],
          ["CODING_CACHE_R2_ACCESS_KEY_ID", "direct-access"],
          ["CODING_CACHE_R2_SECRET_ACCESS_KEY", "direct-secret"],
        ]),
      );

      return Effect.gen(function* () {
        const cache = yield* CodingWorkspaceCache;
        yield* cache.restore(
          {
            repositoryId: "repository-1",
            repositoryPath: "/vercel/sandbox/repositories/example",
            sandbox,
            workspaceId: "workspace-1",
          },
          [{ name: "pnpm", paths: ["node_modules/.pnpm"] }],
        );

        const mount = calls.find(({ command }) => command === "mount-s3");

        expect(mount?.args).not.toContain("direct-access");
        expect(mount?.args).not.toContain("direct-secret");
        expect(mount?.args).not.toContain("--no-sign-request");
        expect(mount?.environment).toEqual({
          AWS_ACCESS_KEY_ID: "direct-access",
          AWS_REGION: "auto",
          AWS_SECRET_ACCESS_KEY: "direct-secret",
        });
      }).pipe(
        Effect.provide(CodingWorkspaceCache.Default),
        Effect.scoped,
        Effect.withConfigProvider(provider),
      );
    },
  );

  it.effect("keeps unrestricted egress when the cache is not configured", () =>
    Effect.gen(function* () {
      const cache = yield* CodingWorkspaceCache;

      expect(cache.networkPolicy).toBe("allow-all");
    }).pipe(
      Effect.provide(CodingWorkspaceCache.Default),
      Effect.scoped,
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );

  it("accepts regular repository-relative members", () => {
    expect(
      safeArchiveListing(
        "-rw-r--r-- user/group 10 2026-08-29 12:00 package-lock.json\ndrwxr-xr-x user/group 0 2026-08-29 12:00 node_modules",
      ),
    ).toBe(true);
  });

  it("rejects traversal, git metadata, and link members", () => {
    expect(safeArchiveListing("-rw-r--r-- user/group 10 2026-08-29 12:00 ../outside")).toBe(false);
    expect(safeArchiveListing("-rw-r--r-- user/group 10 2026-08-29 12:00 .git/config")).toBe(false);
    expect(
      safeArchiveListing("lrwxrwxrwx user/group 0 2026-08-29 12:00 node_modules -> /tmp"),
    ).toBe(false);
    expect(safeArchiveListing("hrw-r--r-- user/group 0 2026-08-29 12:00 node_modules/link")).toBe(
      false,
    );
  });

  it("rejects members outside the configured cache paths", () => {
    expect(
      safeArchiveListing(
        "-rw-r--r-- user/group 10 2026-08-29 12:00 node_modules/.pnpm/index.json",
        ["node_modules/.pnpm"],
      ),
    ).toBe(true);
    expect(
      safeArchiveListing("-rw-r--r-- user/group 10 2026-08-29 12:00 reintersect.toml", [
        "node_modules/.pnpm",
      ]),
    ).toBe(false);
  });
});
