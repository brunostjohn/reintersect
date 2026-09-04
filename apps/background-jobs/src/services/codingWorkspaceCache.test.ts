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

describe("coding workspace cache archives", () => {
  it.effect("mounts the workspace namespace unsigned through the proxied endpoint", () => {
    const commands: Array<string> = [];
    const environments: Array<Readonly<Record<string, string>> | undefined> = [];
    const sandbox = {
      executeCommand: ({
        command,
        environment,
      }: {
        readonly command: string;
        readonly environment?: Readonly<Record<string, string>>;
      }) => {
        commands.push(command);
        environments.push(environment);

        return Effect.succeed({
          commandId: `command-${commands.length}`,
          exitCode: commands.length === 1 ? 0 : 3,
          output: "",
          stderr: "",
          stdout: "",
        });
      },
    } as unknown as VercelSandboxInstance;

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

      expect(commands[0]).toMatch(/--prefix 'v1\/[a-f0-9]{32}\/'/);
      expect(commands[0]).toContain("--no-sign-request");
      expect(commands[0]).toContain("--force-path-style");
      expect(commands[0]).toContain("--endpoint-url 'https://example.r2.cloudflarestorage.com'");
      expect(environments[0]).toBeUndefined();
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
      const commands: string[] = [];
      const environments: Array<Readonly<Record<string, string>> | undefined> = [];
      const sandbox = {
        executeCommand: (options: {
          readonly command: string;
          readonly environment?: Readonly<Record<string, string>>;
        }) => {
          commands.push(options.command);
          environments.push(options.environment);
          return Effect.succeed({
            commandId: "mount",
            exitCode: commands.length === 1 ? 0 : 3,
            output: "",
            stderr: "",
            stdout: "",
          });
        },
      } as unknown as VercelSandboxInstance;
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

        expect(commands[0]).not.toContain("direct-access");
        expect(commands[0]).not.toContain("direct-secret");
        expect(commands[0]).not.toContain("--no-sign-request");
        expect(environments[0]).toEqual({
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
