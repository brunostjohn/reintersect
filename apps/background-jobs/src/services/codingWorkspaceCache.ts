import type {
  VercelSandboxInstance,
  VercelSandboxNetworkPolicy,
} from "@reintersect/effect/services";
import type { WorkspaceCacheConfiguration } from "./codingWorkspaceConfiguration";
import { createHash } from "node:crypto";
import { codingCacheProxyUrl } from "@reintersect/effect/utils";
import { Config, Effect, Schema } from "effect";
import { shellQuote } from "./codingWorkspaceHelpers";
import { type SandboxStorageStageError, sandboxStorageAuthMode } from "./sandboxStorageAuth";

export const CODING_CACHE_MOUNT_PATH = "/mnt/reintersect-cache";
export const CODING_CACHE_NAMESPACE_VERSION = "v1";

export class CodingWorkspaceCacheConfigurationError extends Schema.TaggedError<CodingWorkspaceCacheConfigurationError>()(
  "CodingWorkspaceCacheConfigurationError",
  { message: Schema.String },
) {}

export class CodingWorkspaceCacheError extends Schema.TaggedError<CodingWorkspaceCacheError>()(
  "CodingWorkspaceCacheError",
  { message: Schema.String },
) {}

export interface CodingWorkspaceCacheTarget {
  readonly repositoryId: string;
  readonly repositoryPath: string;
  readonly sandbox: VercelSandboxInstance;
  readonly workspaceId: string;
}

export interface CodingWorkspaceCacheResult {
  readonly cacheName: string;
  readonly state: "disabled" | "cold" | "restored" | "saved" | "warning";
  readonly warning?: string;
}

const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 32);

const cacheObjectPath = (
  target: CodingWorkspaceCacheTarget,
  configuration: WorkspaceCacheConfiguration,
  keyFilesHash: string | undefined,
) =>
  `${[
    digest(target.repositoryId),
    digest({
      name: configuration.name,
      paths: configuration.paths,
      keyFiles: configuration.key_files ?? [],
    }),
    keyFilesHash ?? "current",
  ].join("/")}.tar.gz`;

const commandFailure = (operation: string) =>
  new CodingWorkspaceCacheError({ message: `Coding cache ${operation} failed.` });

const safeArchiveMember = (member: string) => {
  const normalized = member.replace(/^\.\//, "");
  const segments = normalized.split("/");

  return (
    normalized !== "" &&
    !normalized.startsWith("/") &&
    !normalized.includes("\\") &&
    !segments.includes("..") &&
    !segments.includes(".git")
  );
};

export const safeArchiveListing = (listing: string, allowedPaths?: ReadonlyArray<string>) =>
  listing
    .split("\n")
    .filter(Boolean)
    .every((line) => {
      const [type] = line;
      if (type === "l" || type === "h") return false;
      const fields = line.trim().split(/\s+/);
      const member = fields.slice(5).join(" ").replace(/\/$/, "");

      return (
        safeArchiveMember(member) &&
        (allowedPaths === undefined ||
          allowedPaths.some((path) => member === path || member.startsWith(`${path}/`)))
      );
    });

export class CodingWorkspaceCache extends Effect.Service<CodingWorkspaceCache>()(
  "@reintersect/background-jobs/CodingWorkspaceCache",
  {
    scoped: Effect.gen(function* () {
      const config = yield* Config.all({
        endpoint: Config.string("CODING_CACHE_R2_ENDPOINT").pipe(Config.withDefault("")),
        bucket: Config.string("CODING_CACHE_R2_BUCKET_NAME").pipe(Config.withDefault("")),
        appEnv: Config.string("APP_ENV").pipe(Config.withDefault("development")),
        appStage: Config.string("APP_STAGE").pipe(Config.withDefault("unknown")),
        accessKeyId: Config.string("CODING_CACHE_R2_ACCESS_KEY_ID").pipe(Config.withDefault("")),
        secretAccessKey: Config.string("CODING_CACHE_R2_SECRET_ACCESS_KEY").pipe(
          Config.withDefault(""),
        ),
        attachmentEndpoint: Config.string("AGENT_ATTACHMENTS_R2_ENDPOINT").pipe(
          Config.withDefault(""),
        ),
        attachmentBucket: Config.string("AGENT_ATTACHMENTS_R2_BUCKET_NAME").pipe(
          Config.withDefault(""),
        ),
      });
      const authMode = yield* Effect.try({
        try: () => sandboxStorageAuthMode(config.appStage, config.appEnv),
        catch: (error) => error as SandboxStorageStageError,
      });
      const enabled =
        authMode !== "disabled" &&
        config.endpoint !== "" &&
        config.bucket !== "" &&
        (authMode === "proxy" || (config.accessKeyId !== "" && config.secretAccessKey !== ""));
      const attachmentsEnabled =
        authMode !== "disabled" &&
        config.attachmentEndpoint !== "" &&
        config.attachmentBucket !== "";
      const endpointHost = yield* enabled
        ? Effect.try({
            try: () => new URL(config.endpoint).host,
            catch: () =>
              new CodingWorkspaceCacheConfigurationError({
                message: "CODING_CACHE_R2_ENDPOINT must be a valid URL.",
              }),
          })
        : Effect.succeed("");
      const attachmentEndpointHost = yield* !attachmentsEnabled
        ? Effect.succeed("")
        : Effect.try({
            try: () => new URL(config.attachmentEndpoint).host,
            catch: () =>
              new CodingWorkspaceCacheConfigurationError({
                message: "AGENT_ATTACHMENTS_R2_ENDPOINT must be a valid URL.",
              }),
          });
      const networkPolicy: VercelSandboxNetworkPolicy =
        (enabled || attachmentsEnabled) && authMode === "proxy"
          ? {
              allow: {
                ...Object.fromEntries(
                  [endpointHost, attachmentEndpointHost]
                    .filter(Boolean)
                    .map((host) => [host, [{ forwardURL: codingCacheProxyUrl }]]),
                ),
                "*": [],
              },
            }
          : "allow-all";
      const unavailable = (configurations: ReadonlyArray<WorkspaceCacheConfiguration>) =>
        configurations.map(
          ({ name }) =>
            ({
              cacheName: name,
              state: "warning",
              warning: "The build cache isn't configured, so setup ran without it.",
            }) satisfies CodingWorkspaceCacheResult,
        );

      const mount = Effect.fn("codingWorkspaceCache.mount")(function* (
        target: CodingWorkspaceCacheTarget,
      ) {
        if (!enabled) return;

        const prefix = `${CODING_CACHE_NAMESPACE_VERSION}/${digest(target.workspaceId)}/`;
        const authentication = authMode === "proxy" ? "--no-sign-request" : "";
        const command = [
          "if ! command -v mount-s3 >/dev/null 2>&1; then",
          "curl --fail --location --output /tmp/mount-s3.deb https://s3.amazonaws.com/mountpoint-s3-release/latest/x86_64/mount-s3.deb",
          "sudo apt-get update",
          "sudo apt-get install -y /tmp/mount-s3.deb",
          "fi",
          `mkdir -p -- ${shellQuote(CODING_CACHE_MOUNT_PATH)}`,
          `if ! mountpoint -q -- ${shellQuote(CODING_CACHE_MOUNT_PATH)}; then`,
          `nohup mount-s3 ${shellQuote(config.bucket)} ${shellQuote(CODING_CACHE_MOUNT_PATH)} --prefix ${shellQuote(prefix)} --endpoint-url ${shellQuote(config.endpoint)} ${authentication} --force-path-style --allow-overwrite --allow-delete >/tmp/reintersect-cache-mount.log 2>&1 &`,
          "for attempt in $(seq 1 30); do",
          `mountpoint -q -- ${shellQuote(CODING_CACHE_MOUNT_PATH)} && break`,
          "sleep 1",
          "done",
          `mountpoint -q -- ${shellQuote(CODING_CACHE_MOUNT_PATH)}`,
          "fi",
        ].join("\n");
        const result = yield* target.sandbox
          .executeCommand({
            command,
            environment:
              authMode === "direct"
                ? {
                    AWS_ACCESS_KEY_ID: config.accessKeyId,
                    AWS_SECRET_ACCESS_KEY: config.secretAccessKey,
                    AWS_REGION: "auto",
                  }
                : undefined,
          })
          .pipe(Effect.mapError(() => commandFailure("mount")));

        if (result.exitCode !== 0) return yield* commandFailure("mount");
      });

      const keyFilesHash = Effect.fn("codingWorkspaceCache.keyFilesHash")(function* (
        target: CodingWorkspaceCacheTarget,
        configuration: WorkspaceCacheConfiguration,
      ) {
        if (configuration.key_files === undefined || configuration.key_files.length === 0)
          return undefined;

        const result = yield* target.sandbox
          .executeCommand({
            cwd: target.repositoryPath,
            command: `sha256sum -- ${configuration.key_files.map(shellQuote).join(" ")} | sha256sum`,
          })
          .pipe(Effect.mapError(() => commandFailure("fingerprint")));
        if (result.exitCode !== 0) return yield* commandFailure("fingerprint");

        return result.stdout.trim().split(/\s+/)[0];
      });

      const restore = Effect.fn("codingWorkspaceCache.restore")(function* (
        target: CodingWorkspaceCacheTarget,
        configurations: ReadonlyArray<WorkspaceCacheConfiguration>,
      ) {
        if (configurations.length === 0)
          return [] satisfies ReadonlyArray<CodingWorkspaceCacheResult>;
        if (!enabled) return unavailable(configurations);

        const mounted = yield* mount(target).pipe(
          Effect.as(true),
          Effect.orElseSucceed(() => false),
        );
        if (!mounted)
          return configurations.map(
            ({ name }) =>
              ({
                cacheName: name,
                state: "warning",
                warning: "The build cache couldn't be opened, so setup ran without it.",
              }) satisfies CodingWorkspaceCacheResult,
          );

        return yield* Effect.forEach(configurations, (configuration) =>
          Effect.gen(function* () {
            const fingerprint = yield* keyFilesHash(target, configuration);
            const object = `${CODING_CACHE_MOUNT_PATH}/${cacheObjectPath(target, configuration, fingerprint)}`;
            const listing = yield* target.sandbox
              .executeCommand({
                cwd: target.repositoryPath,
                command: `if test -f ${shellQuote(object)}; then tar --list --verbose --file ${shellQuote(object)}; else exit 3; fi`,
              })
              .pipe(Effect.mapError(() => commandFailure("restore")));

            if (listing.exitCode === 3) {
              return {
                cacheName: configuration.name,
                state: "cold",
              } satisfies CodingWorkspaceCacheResult;
            }
            if (
              listing.exitCode !== 0 ||
              !safeArchiveListing(listing.stdout, configuration.paths)
            ) {
              return {
                cacheName: configuration.name,
                state: "warning",
                warning: "The saved cache couldn't be used, so setup ran without it.",
              } satisfies CodingWorkspaceCacheResult;
            }
            const result = yield* target.sandbox
              .executeCommand({
                cwd: target.repositoryPath,
                command: `tar --extract --gzip --file ${shellQuote(object)} --directory ${shellQuote(target.repositoryPath)} --no-same-owner --no-same-permissions`,
              })
              .pipe(Effect.mapError(() => commandFailure("restore")));

            return {
              cacheName: configuration.name,
              state: result.exitCode === 0 ? "restored" : "cold",
            } satisfies CodingWorkspaceCacheResult;
          }).pipe(
            Effect.orElseSucceed(
              () =>
                ({
                  cacheName: configuration.name,
                  state: "warning",
                  warning: "The saved cache couldn't be restored, so setup ran without it.",
                }) satisfies CodingWorkspaceCacheResult,
            ),
          ),
        );
      });

      const save = Effect.fn("codingWorkspaceCache.save")(function* (
        target: CodingWorkspaceCacheTarget,
        configurations: ReadonlyArray<WorkspaceCacheConfiguration>,
      ) {
        if (configurations.length === 0)
          return [] satisfies ReadonlyArray<CodingWorkspaceCacheResult>;
        if (!enabled) return unavailable(configurations);

        const mounted = yield* mount(target).pipe(
          Effect.as(true),
          Effect.orElseSucceed(() => false),
        );
        if (!mounted)
          return configurations.map(
            ({ name }) =>
              ({
                cacheName: name,
                state: "warning",
                warning: "The build cache couldn't be opened, so setup ran without it.",
              }) satisfies CodingWorkspaceCacheResult,
          );

        return yield* Effect.forEach(configurations, (configuration) =>
          Effect.gen(function* () {
            const fingerprint = yield* keyFilesHash(target, configuration);
            const object = `${CODING_CACHE_MOUNT_PATH}/${cacheObjectPath(target, configuration, fingerprint)}`;
            const paths = configuration.paths.map(shellQuote).join(" ");
            const result = yield* target.sandbox
              .executeCommand({
                cwd: target.repositoryPath,
                command: `mkdir -p -- ${shellQuote(object.slice(0, object.lastIndexOf("/")))} && tar --create --gzip --file ${shellQuote(object)} --directory ${shellQuote(target.repositoryPath)} -- ${paths}`,
                timeoutMs: 5 * 60 * 1000,
              })
              .pipe(Effect.mapError(() => commandFailure("save")));

            return {
              cacheName: configuration.name,
              state: result.exitCode === 0 ? "saved" : "warning",
              warning:
                result.exitCode === 0
                  ? undefined
                  : "The build cache couldn't be saved, so the next run starts cold.",
            } satisfies CodingWorkspaceCacheResult;
          }).pipe(
            Effect.orElseSucceed(
              () =>
                ({
                  cacheName: configuration.name,
                  state: "warning",
                  warning: "The build cache couldn't be saved, so the next run starts cold.",
                }) satisfies CodingWorkspaceCacheResult,
            ),
          ),
        );
      });

      return { networkPolicy, restore, save };
    }),
  },
) {}
