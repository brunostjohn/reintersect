import type { NetworkPolicy, Sandbox as SdkSandbox } from "@vercel/sandbox";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import { beforeEach, vi } from "vitest";
import { VercelSandbox } from "./service";

const getOrCreate = vi.hoisted(() => vi.fn());
const get = vi.hoisted(() => vi.fn());

vi.mock("@vercel/sandbox", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@vercel/sandbox")>()),
  Sandbox: { getOrCreate, get },
}));

const CONFIG = ConfigProvider.fromMap(
  new Map([
    ["VERCEL_SANDBOX_PROJECT_ID", "project-1"],
    ["VERCEL_TEAM_ID", "team-1"],
    ["VERCEL_TOKEN", "token-1"],
  ]),
);

const IMAGE = "vcr.vercel.com/reintersect/dashboard/reintersect-sandbox:staging-b5add12cec56";

const CUSTOM_POLICY: NetworkPolicy = {
  allow: {
    "example.r2.cloudflarestorage.com": [],
    "registry.npmjs.org": [],
  },
};

describe("VercelSandbox", () => {
  it.scoped("loads existing preview sessions without resuming the VM", () =>
    Effect.gen(function* () {
      get.mockResolvedValue({ name: "preview-sandbox", status: "stopped" });
      const service = yield* VercelSandbox;
      const sandbox = yield* service.getSandboxWithoutResume("preview-sandbox");
      expect(sandbox.id).toBe("preview-sandbox");
      expect(get).toHaveBeenCalledWith(
        expect.objectContaining({ name: "preview-sandbox", resume: false }),
      );
      expect(getOrCreate).not.toHaveBeenCalled();
    }).pipe(Effect.provide(VercelSandbox.Default), Effect.withConfigProvider(CONFIG)),
  );

  beforeEach(() => {
    getOrCreate.mockReset();
    get.mockReset();
  });

  it.effect("creates a persistent iad1 sandbox with the requested retention and resources", () => {
    const received = {
      policy: undefined as unknown,
      signal: undefined as AbortSignal | undefined,
    };
    const sdkSandbox = {
      delete: vi.fn(() => Promise.resolve()),
      name: "reintersect-conversation-1",
      status: "running",
      update: (params: unknown, options: { signal?: AbortSignal }) => {
        received.policy = params;
        received.signal = options.signal;

        return Promise.resolve();
      },
    } as unknown as SdkSandbox;
    getOrCreate.mockImplementation(async (options) => {
      await options.onCreate?.(sdkSandbox);

      return sdkSandbox;
    });

    return Effect.gen(function* () {
      const service = yield* VercelSandbox;
      const sandbox = yield* service.createSandbox({
        image: IMAGE,
        name: "reintersect-conversation-1",
        networkPolicy: CUSTOM_POLICY,
      });
      yield* sandbox.commitLease;

      expect(getOrCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          __region: "iad1",
          image: IMAGE,
          keepLastSnapshots: {
            count: 1,
            deleteEvicted: true,
            expiration: 30 * 24 * 60 * 60 * 1000,
          },
          name: "reintersect-conversation-1",
          networkPolicy: CUSTOM_POLICY,
          persistent: true,
          projectId: "project-1",
          resources: { vcpus: 8 },
          snapshotExpiration: 30 * 24 * 60 * 60 * 1000,
          teamId: "team-1",
          timeout: 30 * 60 * 1000,
          token: "token-1",
        }),
      );
      expect(received.policy).toBeUndefined();
    }).pipe(
      Effect.provide(VercelSandbox.Default),
      Effect.withConfigProvider(CONFIG),
      Effect.scoped,
    );
  });

  it.effect("refreshes the network policy on an existing named sandbox", () => {
    const received = {
      policy: undefined as unknown,
      signal: undefined as AbortSignal | undefined,
    };
    const sdkSandbox = {
      name: "reintersect-conversation-1",
      status: "running",
      update: (params: unknown, options: { signal?: AbortSignal }) => {
        received.policy = params;
        received.signal = options.signal;

        return Promise.resolve();
      },
    } as unknown as SdkSandbox;
    getOrCreate.mockResolvedValue(sdkSandbox);

    return Effect.gen(function* () {
      const service = yield* VercelSandbox;

      yield* service.createSandbox({
        image: IMAGE,
        name: "reintersect-conversation-1",
        networkPolicy: CUSTOM_POLICY,
      });

      expect(received.policy).toEqual({ networkPolicy: CUSTOM_POLICY });
      expect(received.signal).toBeInstanceOf(AbortSignal);
    }).pipe(
      Effect.provide(VercelSandbox.Default),
      Effect.withConfigProvider(CONFIG),
      Effect.scoped,
    );
  });

  it.effect("defaults an existing sandbox to unrestricted egress", () => {
    const received = { policy: undefined as unknown };
    const sdkSandbox = {
      name: "reintersect-conversation-1",
      status: "running",
      update: (params: unknown) => {
        received.policy = params;

        return Promise.resolve();
      },
    } as unknown as SdkSandbox;
    getOrCreate.mockResolvedValue(sdkSandbox);

    return Effect.gen(function* () {
      const service = yield* VercelSandbox;

      yield* service.createSandbox({ image: IMAGE, name: "reintersect-conversation-1" });

      expect(received.policy).toEqual({ networkPolicy: "allow-all" });
    }).pipe(
      Effect.provide(VercelSandbox.Default),
      Effect.withConfigProvider(CONFIG),
      Effect.scoped,
    );
  });
});
