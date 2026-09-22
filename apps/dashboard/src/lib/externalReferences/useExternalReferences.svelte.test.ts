import type { ExternalReferenceAdapter } from "@reintersect/tiptap-svelte";
import {
  ExternalReferenceDisconnected,
  ExternalReferenceNotFound,
  ExternalReferenceRateLimited,
  ExternalReferenceUnavailable,
  ExternalReferenceWorkspaceMismatch,
  LinearAccountRequired,
  LinearAccountWorkspaceMismatch,
  parseGithubReferenceUrl,
} from "@reintersect/effect/schema";
import { createQuery, QueryClient } from "@tanstack/svelte-query";
import { flushSync } from "svelte";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useExternalReferences } from "./useExternalReferences";

const mocks = vi.hoisted(() => ({
  provide: vi.fn<(adapter: ExternalReferenceAdapter) => void>(),
  capture: vi.fn(),
  read: vi.fn(),
  dispose: async () => {},
}));

const auth = $state({ orgId: "workspace-1", memberId: "member-1" });
const sharedConnection = $state({
  provider: "Linear",
  organizationId: "workspace-1",
  id: "shared",
  accountExternalId: "linear-1",
  status: "Active",
  updatedAt: 1,
});
const personalConnection = $state({
  provider: "Linear",
  memberId: "member-1",
  id: "owned",
  accountExternalId: "person-1",
  updatedAt: 1,
});
const githubConnection = $state({
  provider: "Github",
  organizationId: "workspace-1",
  id: "github-shared",
  accountExternalId: "github-1",
  status: "Active",
  updatedAt: 1,
});
const connections = $state({
  workspace: [sharedConnection, githubConnection],
  personal: [personalConnection],
  admin: true,
});
vi.mock("@reintersect/zero", () => ({
  queries: {
    integrations: {
      workspaceIntegrations: () => "workspace",
      integrationConnections: () => "personal",
    },
  },
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => "workspace" | "personal") => ({
    get current() {
      return connections[query()];
    },
  }),
}));
vi.mock("$lib/hooks", () => ({ useOrgPermissions: () => ({ hasRole: () => connections.admin }) }));

vi.mock("@reintersect/tiptap-svelte", () => ({ setExternalReferenceAdapter: mocks.provide }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$lib/components/authGuard/context", () => ({ useAuthContext: () => auth }));
vi.mock("$lib/effect", async () => {
  const { Context, Effect, Layer, ManagedRuntime, Schema } = await import("effect");
  const { ExternalReferenceError } = await import("@reintersect/effect/schema");
  const { createEffectQueryFromManagedRuntime } = await import("effect-query");
  const client = Context.GenericTag<{
    ResolveExternalReference: (
      input: unknown,
    ) => import("effect").Effect.Effect<unknown, typeof ExternalReferenceError.Type>;
    SearchLinearIssues: (
      input: unknown,
    ) => import("effect").Effect.Effect<unknown, typeof ExternalReferenceError.Type>;
  }>("TestIntegrationsClient");
  const read = (input: unknown) =>
    Effect.tryPromise({
      try: (signal) => mocks.read(input, signal),
      catch: (error) => {
        if (Schema.is(ExternalReferenceError)(error)) return error;
        throw error;
      },
    });
  const runtime = ManagedRuntime.make(
    Layer.succeed(client, { ResolveExternalReference: read, SearchLinearIssues: read }),
  );
  mocks.dispose = () => runtime.dispose();

  return {
    IntegrationsRPCClient: client,
    eq: createEffectQueryFromManagedRuntime(runtime),
  };
});
vi.mock("@tanstack/svelte-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/svelte-query")>()),
  useQueryClient: () => queryClient,
}));

const queryClient = new QueryClient();
const target = { provider: "linear" as const, identifier: "REI-123" };
const details = {
  ...target,
  url: "https://linear.app/acme/issue/REI-123",
  title: "Fix retries",
  description: null,
  status: null,
  assignee: null,
  priority: null,
  project: null,
};

const setup = () => {
  useExternalReferences();
  const adapter = mocks.provide.mock.calls[0]?.[0];
  if (!adapter) throw new Error("Reference adapter was not provided");
  return adapter;
};

const requireSearch = (adapter: ExternalReferenceAdapter) => {
  const search = adapter.searchQueryOptions;
  if (!search) throw new Error("Linear search was not provided");
  return search;
};

beforeEach(() => {
  auth.orgId = "workspace-1";
  auth.memberId = "member-1";
  mocks.provide.mockClear();
  mocks.capture.mockReset();
  mocks.read.mockReset().mockResolvedValue(details);
  githubConnection.updatedAt = 1;
  githubConnection.status = "Active";
  sharedConnection.updatedAt = 1;
  sharedConnection.accountExternalId = "linear-1";
  personalConnection.updatedAt = 1;
  personalConnection.accountExternalId = "person-1";
  connections.admin = true;
});
afterEach(() => queryClient.clear());
afterAll(() => mocks.dispose());

describe("workspace external reference cache", () => {
  it.each([0, 31_000])("refreshes persisted data only when stale (age %s)", async (age) => {
    const defaults = queryClient.getDefaultOptions();
    queryClient.setDefaultOptions({
      ...defaults,
      queries: { ...defaults.queries, refetchOnMount: false },
    });
    const adapter = setup();
    const options = adapter.queryOptions(target);
    queryClient.setQueryData(options.queryKey, details, { updatedAt: Date.now() - age });
    const dispose = $effect.root(() => {
      createQuery(
        () => adapter.queryOptions(target),
        () => queryClient,
      );
    });
    try {
      flushSync();
      if (age > 30_000) {
        await vi.waitFor(() => expect(mocks.read).toHaveBeenCalledTimes(1));
      } else {
        expect(mocks.read).not.toHaveBeenCalled();
      }
    } finally {
      dispose();
      queryClient.setDefaultOptions(defaults);
    }
  });

  it("offers workspace recovery only to admins and owners", () => {
    const adapter = setup();
    expect(adapter.linearWorkspaceSettingsHref).toBe("/settings/workspace/integrations");
    connections.admin = false;
    expect(adapter.linearWorkspaceSettingsHref).toBeUndefined();
  });

  it("captures insertion usage with only a provider and closed source", () => {
    const adapter = setup();
    adapter.onReferenceInserted?.({ provider: "linear", source: "search" });
    expect(mocks.capture.mock.calls).toEqual([
      ["external_reference_inserted", { provider: "linear", source: "search" }],
    ]);
  });

  it("shares cooldown across searches and previews and allows retry after the deadline", async () => {
    const adapter = setup();
    const failure = new ExternalReferenceRateLimited({
      message: "Linear is temporarily rate limited",
      retryAt: Date.now() + 60_000,
    });
    mocks.read.mockRejectedValueOnce(failure);
    await expect(queryClient.fetchQuery(requireSearch(adapter)("retry"))).rejects.toEqual(failure);
    await expect(adapter.resolve(target)).rejects.toEqual(failure);
    await expect(queryClient.fetchQuery(requireSearch(adapter)("other", "active"))).rejects.toEqual(
      failure,
    );
    expect(mocks.read).toHaveBeenCalledTimes(1);

    queryClient.setQueryData(
      ["externalReferenceCooldown", adapter.scopeKey()],
      new ExternalReferenceRateLimited({ message: failure.message, retryAt: Date.now() - 1 }),
    );
    expect(await adapter.resolve(target)).toEqual(details);
    expect(mocks.read).toHaveBeenCalledTimes(2);
  });

  it("does not carry a cooldown into a reconnected workspace", async () => {
    const adapter = setup();
    mocks.read.mockRejectedValueOnce(
      new ExternalReferenceRateLimited({
        message: "Linear is temporarily rate limited",
        retryAt: Date.now() + 60_000,
      }),
    );
    await expect(adapter.resolve(target)).rejects.toMatchObject({
      _tag: "ExternalReferenceRateLimited",
    });
    sharedConnection.updatedAt = 2;
    expect(await adapter.resolve(target)).toEqual(details);
    expect(mocks.read).toHaveBeenCalledTimes(2);
  });

  it("continues serving fresh cached details during a provider cooldown", async () => {
    const adapter = setup();
    await adapter.resolve(target);
    mocks.read.mockRejectedValueOnce(
      new ExternalReferenceRateLimited({
        message: "Linear is temporarily rate limited",
        retryAt: Date.now() + 60_000,
      }),
    );
    await expect(queryClient.fetchQuery(requireSearch(adapter)("retry"))).rejects.toMatchObject({
      _tag: "ExternalReferenceRateLimited",
    });
    expect(await adapter.resolve(target)).toEqual(details);
    expect(mocks.read).toHaveBeenCalledTimes(2);
  });

  it("does not record an old-scope rate-limit response after the connection changes", async () => {
    const adapter = setup();
    const oldScope = adapter.scopeKey();
    mocks.read.mockImplementationOnce(() => {
      sharedConnection.updatedAt = 2;
      return Promise.reject(
        new ExternalReferenceRateLimited({
          message: "Linear is temporarily rate limited",
          retryAt: Date.now() + 60_000,
        }),
      );
    });

    await expect(adapter.resolve(target)).rejects.toMatchObject({
      _tag: "ExternalReferenceRateLimited",
    });
    expect(queryClient.getQueryData(["externalReferenceCooldown", oldScope])).toBeUndefined();
    expect(
      queryClient.getQueryData(["externalReferenceCooldown", adapter.scopeKey()]),
    ).toBeUndefined();
    expect(await adapter.resolve(target)).toEqual(details);
  });

  it("shares valid URL variants while preserving each comment destination", async () => {
    const adapter = setup();
    await adapter.resolve({ ...target, url: `${details.url}/old-title?source=copy#comment-one` });
    const result = await adapter.resolve({
      ...target,
      url: `${details.url}/new-title#comment-two`,
    });
    expect(mocks.read).toHaveBeenCalledTimes(1);
    expect(result.url).toBe(`${details.url}#comment-two`);
  });

  it("seeds hover and bare-ID entries from search without bypassing workspace URL checks", async () => {
    const adapter = setup();
    mocks.read.mockResolvedValueOnce({ issues: [details], nextCursor: null });
    await queryClient.fetchQuery(requireSearch(adapter)("Fix"));
    expect(await adapter.resolve(target)).toEqual(details);
    expect(await adapter.resolve({ ...target, url: `${details.url}/any-title` })).toEqual(details);
    expect(mocks.read).toHaveBeenCalledTimes(1);
    mocks.read.mockRejectedValueOnce(
      new ExternalReferenceWorkspaceMismatch({ message: "Wrong workspace" }),
    );
    await expect(
      adapter.resolve({ ...target, url: "https://linear.app/other/issue/REI-123" }),
    ).rejects.toMatchObject({ _tag: "ExternalReferenceWorkspaceMismatch" });
    expect(mocks.read).toHaveBeenCalledTimes(2);
    expect(
      queryClient.getQueryCache().find({ queryKey: adapter.queryOptions(target).queryKey })?.gcTime,
    ).toBe(120_000);
  });

  it("invalidates on reconnect and linked personal identity updates", async () => {
    const adapter = setup();
    await adapter.resolve(target);
    sharedConnection.updatedAt = 2;
    await adapter.resolve(target);
    sharedConnection.accountExternalId = "linear-2";
    await adapter.resolve(target);
    personalConnection.accountExternalId = "person-2";
    await adapter.resolve(target);
    personalConnection.updatedAt = 2;
    await adapter.resolve(target);
    expect(mocks.read).toHaveBeenCalledTimes(5);
  });

  it("requests only the first page with the selected filter", async () => {
    const options = requireSearch(setup())("  retry  ", "assigned");
    const first = { issues: [details], nextCursor: "next-page" };
    mocks.read.mockResolvedValueOnce(first);

    const result = await queryClient.fetchQuery(options);

    expect(result).toEqual(first);
    expect(mocks.read.mock.calls.map(([input]) => input)).toEqual([
      { query: "retry", filter: "assigned" },
    ]);
  });

  it("interrupts a canceled search without priming hover entries from its late response", async () => {
    const adapter = setup();
    const options = requireSearch(adapter)("retry");
    const pending = Promise.withResolvers<{ issues: (typeof details)[]; nextCursor: null }>();
    mocks.read.mockReturnValueOnce(pending.promise);
    const result = queryClient.fetchQuery(options).catch((error: unknown) => error);

    await vi.waitFor(() => expect(mocks.read).toHaveBeenCalledTimes(1));
    await queryClient.cancelQueries({ queryKey: options.queryKey });
    expect(mocks.read.mock.calls[0]?.[1].aborted).toBe(true);
    pending.resolve({ issues: [details], nextCursor: null });

    expect(await result).toMatchObject({ revert: true });
    expect(queryClient.getQueryData(options.queryKey)).toBeUndefined();
    expect(queryClient.getQueryData(adapter.queryOptions(target).queryKey)).toBeUndefined();
  });

  it("provides a personal connector settings destination without starting a read", () => {
    expect(setup().linearAccountSettingsHref).toBe("/settings/agents/connectors");
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("preserves the missing personal account failure through the real assigned-search wrapper", async () => {
    const adapter = setup();
    const failure = new LinearAccountRequired({ message: "Connect your personal Linear account." });
    mocks.read.mockRejectedValue(failure);
    const options = adapter.searchQueryOptions?.("", "assigned");
    if (!options) throw new Error("Linear search was not provided");

    await expect(queryClient.fetchQuery(options)).rejects.toMatchObject({
      _tag: "LinearAccountRequired",
      message: failure.message,
    });
  });
  it.each([
    new ExternalReferenceDisconnected({ message: "Reconnect" }),
    new ExternalReferenceNotFound({ message: "Unavailable" }),
    new ExternalReferenceWorkspaceMismatch({ message: "Different workspace" }),
    new ExternalReferenceUnavailable({ message: "Temporary failure" }),
    new LinearAccountWorkspaceMismatch({ message: "Reconnect the matching Linear account" }),
  ])(
    "preserves $_tag through the real Effect query wrapper for reads and searches",
    async (failure) => {
      const adapter = setup();
      mocks.read.mockRejectedValue(failure);
      await expect(adapter.resolve(target)).rejects.toMatchObject({
        _tag: failure._tag,
        message: failure.message,
      });
      await expect(queryClient.fetchQuery(requireSearch(adapter)("retry"))).rejects.toMatchObject({
        _tag: failure._tag,
        message: failure.message,
      });
    },
  );

  it("does not disguise unexpected defects as domain failures", async () => {
    const adapter = setup();
    mocks.read.mockRejectedValue(new Error("Unexpected defect"));
    await expect(adapter.resolve(target)).rejects.toMatchObject({ _tag: "EffectQueryDefect" });
  });
  it("does not fetch on setup and deduplicates repeated resolutions", async () => {
    const adapter = setup();
    expect(mocks.read).not.toHaveBeenCalled();

    expect(await Promise.all([adapter.resolve(target), adapter.resolve(target)])).toEqual([
      details,
      details,
    ]);
    await adapter.resolve(target);
    expect(mocks.read).toHaveBeenCalledTimes(1);
  });

  it("partitions cache entries by workspace, member, and supplied URL", async () => {
    const adapter = setup();
    await adapter.resolve(target);
    auth.orgId = "workspace-2";
    await adapter.resolve(target);
    auth.memberId = "member-2";
    await adapter.resolve(target);
    await adapter.resolve({ ...target, url: details.url });

    expect(mocks.read).toHaveBeenCalledTimes(4);
    expect(adapter.scopeKey()).toContain("workspace-2");
  });

  it("uses bounded ephemeral caching without automatic retries", () => {
    const options = setup().queryOptions(target);
    expect(options).toMatchObject({
      staleTime: 30_000,
      gcTime: 120_000,
      retry: false,
      refetchOnWindowFocus: false,
    });
  });

  it("keeps Linear searches separate and scopes normalized queries to the current member", () => {
    const adapter = setup();
    const search = adapter.searchQueryOptions;
    if (!search) throw new Error("Linear search was not provided");

    expect(search("  retry timeout  ")).toMatchObject({
      queryKey: ["linearIssueSearch", adapter.scopeKey(), "retry timeout", "all"],
      enabled: true,
      staleTime: 30_000,
      gcTime: 120_000,
      retry: false,
    });
    expect(search("r").enabled).toBe(false);
    expect(search("a".repeat(201)).enabled).toBe(false);
    expect(search(`https://linear.app/acme/issue/REI-123/${"a".repeat(250)}`).enabled).toBe(true);
    expect(search(`https://example.com/${"a".repeat(250)}`).enabled).toBe(false);
    expect(search("").enabled).toBe(true);
    expect(search("retry timeout", "assigned").queryKey).not.toEqual(
      search("retry timeout", "active").queryKey,
    );
    auth.orgId = "workspace-2";
    auth.memberId = "member-2";
    expect(search("retry timeout").queryKey).toEqual([
      "linearIssueSearch",
      adapter.scopeKey(),
      "retry timeout",
      "all",
    ]);
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("rejects a search started for a previous workspace before calling Linear", async () => {
    const options = setup().searchQueryOptions?.("retries");
    if (!options) throw new Error("Linear search was not provided");

    auth.orgId = "workspace-2";
    await expect(queryClient.fetchQuery(options)).rejects.toThrow("Workspace changed");
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("rejects an in-flight result after the workspace changes", async () => {
    const options = setup().searchQueryOptions?.("retries");
    if (!options) throw new Error("Linear search was not provided");

    mocks.read.mockImplementationOnce(() => {
      auth.orgId = "workspace-2";
      return Promise.resolve({ issues: [details] });
    });
    await expect(queryClient.fetchQuery(options)).rejects.toThrow("Workspace changed");
    expect(queryClient.getQueryData(options.queryKey)).toBeUndefined();
  });

  it("refreshes a mounted query when connection, workspace, or member getters change", async () => {
    const adapter = setup();
    mocks.read.mockResolvedValue({ issues: [] });
    const dispose = $effect.root(() => {
      createQuery(
        () => requireSearch(adapter)("retry", "assigned"),
        () => queryClient,
      );
    });

    try {
      flushSync();
      await vi.waitFor(() =>
        expect(
          queryClient.getQueryData(["linearIssueSearch", adapter.scopeKey(), "retry", "assigned"]),
        ).toEqual({ issues: [] }),
      );
      sharedConnection.updatedAt = 2;
      flushSync();
      await vi.waitFor(() =>
        expect(
          queryClient.getQueryData(requireSearch(adapter)("retry", "assigned").queryKey),
        ).toEqual({ issues: [] }),
      );
      auth.orgId = "workspace-2";
      flushSync();
      await vi.waitFor(() =>
        expect(
          queryClient.getQueryData(["linearIssueSearch", adapter.scopeKey(), "retry", "assigned"]),
        ).toEqual({ issues: [] }),
      );
      auth.memberId = "member-2";
      flushSync();
      await vi.waitFor(() =>
        expect(
          queryClient.getQueryData(["linearIssueSearch", adapter.scopeKey(), "retry", "assigned"]),
        ).toEqual({ issues: [] }),
      );
    } finally {
      dispose();
    }
  });
});

describe("GitHub reference cache", () => {
  const github = parseGithubReferenceUrl(
    "https://github.com/acme/repo/actions/workflows/ci.yml#first",
  );
  if (!github) throw new Error("Invalid fixture URL");
  const githubDetails = {
    ...github,
    title: "CI",
    description: null,
    state: "active",
    path: ".github/workflows/ci.yml",
  };

  it("separates provider rate limits and recovers from GitHub reconnection", async () => {
    const adapter = setup();
    mocks.read.mockRejectedValueOnce(
      new ExternalReferenceRateLimited({ message: "GitHub limit", retryAt: Date.now() + 60_000 }),
    );
    await expect(adapter.resolve(github)).rejects.toMatchObject({
      _tag: "ExternalReferenceRateLimited",
    });
    mocks.read.mockResolvedValueOnce(details);
    expect(await adapter.resolve(target)).toEqual(details);
    mocks.read.mockResolvedValue(githubDetails);
    githubConnection.updatedAt = 2;
    expect(await adapter.resolve(github)).toEqual(githubDetails);
    expect(mocks.read).toHaveBeenCalledTimes(3);
  });

  it("shares fragment variants without conflating workflow filename case", async () => {
    const adapter = setup();
    mocks.read.mockResolvedValue(githubDetails);
    await adapter.resolve(github);
    const second = parseGithubReferenceUrl(github.url.replace("#first", "#second"));
    const differentCase = parseGithubReferenceUrl(github.url.replace("ci.yml", "CI.yml"));
    if (!(second && differentCase)) throw new Error("Invalid fixture URL");
    expect((await adapter.resolve(second)).url).toBe(second.url);
    expect(mocks.read).toHaveBeenCalledTimes(1);
    expect(adapter.queryOptions(differentCase).queryKey).not.toEqual(
      adapter.queryOptions(github).queryKey,
    );
  });

  it("changes GitHub cache identity independently of the Linear connection", () => {
    const adapter = setup();
    const before = adapter.queryOptions(github).queryKey;
    sharedConnection.updatedAt = 2;
    expect(adapter.queryOptions(github).queryKey).toEqual(before);
    githubConnection.status = "Disconnected";
    expect(adapter.queryOptions(github).queryKey).not.toEqual(before);
    expect(adapter.githubWorkspaceSettingsHref).toBe("/settings/workspace/integrations");
    connections.admin = false;
    expect(adapter.githubWorkspaceSettingsHref).toBeUndefined();
  });
});
