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

const HARNESS_RULE_POLICY = {
  allow: {
    "*": [],
    "api.anthropic.com": [
      {
        match: {
          headers: [{ key: { exact: "Authorization" }, value: { exact: "Bearer aisdkhc_x" } }],
        },
        transform: [{ headers: { Authorization: "<redacted>" } }],
      },
    ],
  },
} satisfies NetworkPolicy;

interface PolicyCase {
  readonly current: NetworkPolicy;
  readonly name: string;
  readonly requested: NetworkPolicy;
}

const existingSandbox = (networkPolicy: NetworkPolicy, calls: Array<unknown>) =>
  ({
    name: "reintersect-conversation-1",
    status: "running",
    currentSession: () => ({ networkPolicy }),
    update: (params: unknown) => {
      calls.push(params);

      return Promise.resolve();
    },
  }) as unknown as SdkSandbox;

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

  it.effect.each([
    {
      name: "unrestricted egress",
      current: "allow-all",
      requested: "allow-all",
    },
    {
      name: "a harness credential rule over unrestricted egress",
      current: HARNESS_RULE_POLICY,
      requested: "allow-all",
    },
    {
      name: "the same allow list in list form",
      current: { allow: ["registry.npmjs.org", "example.r2.cloudflarestorage.com"] },
      requested: CUSTOM_POLICY,
    },
  ] satisfies ReadonlyArray<PolicyCase>)(
    "keeps $name on an existing sandbox",
    ({ current, requested }) => {
      const calls: Array<unknown> = [];
      getOrCreate.mockResolvedValue(existingSandbox(current, calls));

      return Effect.gen(function* () {
        const service = yield* VercelSandbox;

        yield* service.createSandbox({
          image: IMAGE,
          name: "reintersect-conversation-1",
          networkPolicy: requested,
        });

        expect(calls).toEqual([]);
      }).pipe(
        Effect.provide(VercelSandbox.Default),
        Effect.withConfigProvider(CONFIG),
        Effect.scoped,
      );
    },
  );

  it.effect.each([
    {
      name: "a restricted allow list",
      current: { allow: ["registry.npmjs.org"] },
      requested: "allow-all",
    },
    {
      name: "denied subnets under a wildcard",
      current: { ...HARNESS_RULE_POLICY, subnets: { deny: ["169.254.169.254/32"] } },
      requested: "allow-all",
    },
    {
      name: "unrestricted egress",
      current: "allow-all",
      requested: CUSTOM_POLICY,
    },
    {
      name: "a different allow list",
      current: { allow: ["registry.npmjs.org"] },
      requested: CUSTOM_POLICY,
    },
  ] satisfies ReadonlyArray<PolicyCase>)(
    "replaces $name when a different policy is requested",
    ({ current, requested }) => {
      const calls: Array<unknown> = [];
      getOrCreate.mockResolvedValue(existingSandbox(current, calls));

      return Effect.gen(function* () {
        const service = yield* VercelSandbox;

        yield* service.createSandbox({
          image: IMAGE,
          name: "reintersect-conversation-1",
          networkPolicy: requested,
        });

        expect(calls).toEqual([{ networkPolicy: requested }]);
      }).pipe(
        Effect.provide(VercelSandbox.Default),
        Effect.withConfigProvider(CONFIG),
        Effect.scoped,
      );
    },
  );

  it.effect.each([
    {
      name: "a harness credential rule over unrestricted egress",
      current: HARNESS_RULE_POLICY,
      cleared: "allow-all",
    },
    {
      name: "a harness credential rule under denied subnets",
      current: { ...HARNESS_RULE_POLICY, subnets: { deny: ["169.254.169.254/32"] } },
      cleared: {
        allow: ["*", "api.anthropic.com"],
        subnets: { deny: ["169.254.169.254/32"] },
      },
    },
  ] satisfies ReadonlyArray<{
    readonly cleared: NetworkPolicy;
    readonly current: NetworkPolicy;
    readonly name: string;
  }>)("clears $name back to its access policy", ({ current, cleared }) => {
    const calls: Array<unknown> = [];
    get.mockResolvedValue(existingSandbox(current, calls));

    return Effect.gen(function* () {
      const service = yield* VercelSandbox;
      const sandbox = yield* service.getSandboxWithoutResume("reintersect-conversation-1");

      yield* sandbox.clearCredentialRules;

      expect(calls).toEqual([{ networkPolicy: cleared }]);
    }).pipe(
      Effect.provide(VercelSandbox.Default),
      Effect.withConfigProvider(CONFIG),
      Effect.scoped,
    );
  });

  it.effect.each(["allow-all", "deny-all", CUSTOM_POLICY] satisfies ReadonlyArray<NetworkPolicy>)(
    "leaves %j alone when it carries no credential rule",
    (current) => {
      const calls: Array<unknown> = [];
      get.mockResolvedValue(existingSandbox(current, calls));

      return Effect.gen(function* () {
        const service = yield* VercelSandbox;
        const sandbox = yield* service.getSandboxWithoutResume("reintersect-conversation-1");

        yield* sandbox.clearCredentialRules;

        expect(calls).toEqual([]);
      }).pipe(
        Effect.provide(VercelSandbox.Default),
        Effect.withConfigProvider(CONFIG),
        Effect.scoped,
      );
    },
  );

  it.effect("clears a credential rule kept on a stopped sandbox", () => {
    const calls: Array<unknown> = [];
    get.mockResolvedValue({
      ...existingSandbox("allow-all", calls),
      networkPolicy: HARNESS_RULE_POLICY,
      currentSession: () => {
        throw new Error("No active session. Run a command or call resume first.");
      },
    });

    return Effect.gen(function* () {
      const service = yield* VercelSandbox;
      const sandbox = yield* service.getSandboxWithoutResume("reintersect-conversation-1");

      yield* sandbox.clearCredentialRules;

      expect(calls).toEqual([{ networkPolicy: "allow-all" }]);
    }).pipe(
      Effect.provide(VercelSandbox.Default),
      Effect.withConfigProvider(CONFIG),
      Effect.scoped,
    );
  });

  it.effect("compares against the sandbox policy when no session is active", () => {
    const calls: Array<unknown> = [];
    getOrCreate.mockResolvedValue({
      ...existingSandbox("allow-all", calls),
      networkPolicy: "allow-all",
      currentSession: () => {
        throw new Error("No active session. Run a command or call resume first.");
      },
    });

    return Effect.gen(function* () {
      const service = yield* VercelSandbox;

      yield* service.createSandbox({ image: IMAGE, name: "reintersect-conversation-1" });

      expect(calls).toEqual([]);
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
