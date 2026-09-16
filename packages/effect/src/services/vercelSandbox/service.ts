import type { VercelSandboxCreateOptions, VercelSandboxCredentials } from "./types";
import { type NetworkPolicy, Sandbox as SdkSandbox } from "@vercel/sandbox";
import { Config, Effect, Redacted, Ref } from "effect";
import { VercelSandboxConfigurationError } from "./errors";
import { VercelSandboxInstance } from "./sandbox";
import { vercelSandboxSdkEffect } from "./sdk";

const DEFAULT_SESSION_TIMEOUT_MS = 30 * 60 * 1000;
const DEFAULT_SNAPSHOT_EXPIRATION_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_VCPUS = 8;
const DEFAULT_IMAGE = "vercel/sandbox/universal:latest";
const DEFAULT_NETWORK_POLICY: NetworkPolicy = "allow-all";

const copyRecord = (value: Readonly<Record<string, string>> | undefined) =>
  value === undefined ? undefined : { ...value };

const copyArray = <A>(value: ReadonlyArray<A> | undefined) =>
  value === undefined ? undefined : [...value];

const applyNetworkPolicy = (sandbox: SdkSandbox, networkPolicy: NetworkPolicy) =>
  vercelSandboxSdkEffect({
    operation: "sandbox.updateNetworkPolicy",
    resourceId: sandbox.name,
    try: (signal) => sandbox.update({ networkPolicy }, { signal }),
  });

export class VercelSandbox extends Effect.Service<VercelSandbox>()(
  "@reintersect/effect/vercelSandbox/VercelSandbox",
  {
    scoped: Effect.gen(function* () {
      const config = yield* Config.all({
        projectId: Config.string("VERCEL_SANDBOX_PROJECT_ID"),
        teamId: Config.string("VERCEL_TEAM_ID"),
        token: Config.redacted("VERCEL_TOKEN"),
      }).pipe(
        Effect.mapError(
          () =>
            new VercelSandboxConfigurationError({
              message: "The Vercel Sandbox configuration is unavailable",
            }),
        ),
      );
      const credentials: VercelSandboxCredentials = {
        projectId: config.projectId,
        teamId: config.teamId,
        token: Redacted.value(config.token),
      };

      const createSandbox = Effect.fn("vercelSandbox.create")(function* (
        options: VercelSandboxCreateOptions,
      ) {
        const networkPolicy = options.networkPolicy ?? DEFAULT_NETWORK_POLICY;

        return yield* Effect.uninterruptibleMask((restore) =>
          restore(
            vercelSandboxSdkEffect({
              operation: "sandbox.create",
              try: async (signal) => {
                const creation = { happened: false };
                const common = {
                  ...credentials,
                  __region: "iad1",
                  env: copyRecord(options.environment),
                  name: options.name,
                  networkPolicy,
                  persistent: true,
                  ports: copyArray(options.ports),
                  resources: { vcpus: options.vcpus ?? DEFAULT_VCPUS },
                  resume: true,
                  signal,
                  snapshotExpiration: DEFAULT_SNAPSHOT_EXPIRATION_MS,
                  tags: copyRecord(options.tags),
                  timeout: options.timeoutMs ?? DEFAULT_SESSION_TIMEOUT_MS,
                  keepLastSnapshots: {
                    count: 1,
                    deleteEvicted: true,
                    expiration: DEFAULT_SNAPSHOT_EXPIRATION_MS,
                  },
                  onCreate: () => {
                    creation.happened = true;

                    return Promise.resolve();
                  },
                };

                if (options.runtime !== undefined) {
                  const sandbox = await SdkSandbox.getOrCreate({
                    ...common,
                    runtime: options.runtime,
                  });

                  return { created: creation.happened, sandbox };
                }

                const sandbox = await SdkSandbox.getOrCreate({
                  ...common,
                  image: options.image ?? DEFAULT_IMAGE,
                });

                return { created: creation.happened, sandbox };
              },
            }),
          ).pipe(
            Effect.flatMap(({ created, sandbox: sdkSandbox }) =>
              Effect.gen(function* () {
                const sandboxRef = yield* Ref.make<SdkSandbox>(sdkSandbox);
                const leaseCommitted = yield* Ref.make(false);

                const sandbox = new VercelSandboxInstance({
                  credentials,
                  deleteUntilLeaseCommitted: created,
                  id: sdkSandbox.name,
                  leaseCommitted,
                  sandbox: sandboxRef,
                });

                const acquired = yield* Effect.acquireRelease(
                  Effect.succeed(sandbox),
                  () => sandbox.release,
                );
                yield* applyNetworkPolicy(sdkSandbox, networkPolicy).pipe(
                  Effect.unless(() => created),
                );

                return acquired;
              }),
            ),
          ),
        );
      });

      const getSandbox = Effect.fn("vercelSandbox.get")(function* (
        sandboxId: string,
        resume = true,
      ) {
        const sdkSandbox = yield* vercelSandboxSdkEffect({
          operation: "sandbox.get",
          resourceId: sandboxId,
          try: (signal) => SdkSandbox.get({ ...credentials, name: sandboxId, resume, signal }),
        });
        const sandboxRef = yield* Ref.make(sdkSandbox);
        const leaseCommitted = yield* Ref.make(true);

        const sandbox = new VercelSandboxInstance({
          credentials,
          deleteUntilLeaseCommitted: false,
          id: sdkSandbox.name,
          leaseCommitted,
          sandbox: sandboxRef,
        });

        return yield* Effect.acquireRelease(Effect.succeed(sandbox), () => sandbox.release);
      });

      const deleteSandbox = Effect.fn("vercelSandbox.delete")(function* (sandboxId: string) {
        const sandbox = yield* vercelSandboxSdkEffect({
          operation: "sandbox.getForDelete",
          resourceId: sandboxId,
          try: (signal) =>
            SdkSandbox.get({ ...credentials, name: sandboxId, resume: false, signal }),
        });

        yield* vercelSandboxSdkEffect({
          operation: "sandbox.delete",
          resourceId: sandboxId,
          try: (signal) => sandbox.delete({ signal }),
        });
      });

      return {
        createSandbox,
        deleteSandbox,
        getSandbox,
        getSandboxWithoutResume: (sandboxId: string) => getSandbox(sandboxId, false),
      };
    }),
  },
) {}
