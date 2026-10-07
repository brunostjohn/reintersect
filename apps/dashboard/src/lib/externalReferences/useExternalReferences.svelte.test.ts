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

interface RefreshAnswer {
  status: "scheduled" | "fresh" | "cooling" | "resolved";
  syncedAt: Date | null;
  retryAt: Date | null;
}

const mocks = vi.hoisted(() => ({
  provide: vi.fn<(adapter: ExternalReferenceAdapter) => void>(),
  capture: vi.fn(),
  read: vi.fn(),
  refresh: vi.fn<(input: unknown, signal: AbortSignal) => Promise<RefreshAnswer>>(),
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

vi.mock("@reintersect/tiptap-svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/tiptap-svelte")>()),
  setExternalReferenceAdapter: mocks.provide,
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$lib/constants", () => ({
  DASHBOARD_URL: "https://preview.reintersect.test",
  SHARE_URL: "https://shared.preview.reintersect.test",
}));
vi.mock("$lib/components/authGuard/context", () => ({ useAuthContext: () => auth }));
vi.mock("$lib/effect", async () => {
  const { Context, Effect, Layer, ManagedRuntime, Schema } = await import("effect");
  const { ExternalReferenceError } = await import("@reintersect/effect/schema");
  const { createEffectQueryFromManagedRuntime } = await import("effect-query");
  const client = Context.GenericTag<{
    ResolveExternalReference: (
      input: unknown,
    ) => import("effect").Effect.Effect<unknown, typeof ExternalReferenceError.Type>;
    RefreshExternalReference: (
      input: unknown,
    ) => import("effect").Effect.Effect<RefreshAnswer, typeof ExternalReferenceError.Type>;
    SearchLinearIssues: (
      input: unknown,
    ) => import("effect").Effect.Effect<unknown, typeof ExternalReferenceError.Type>;
    SearchGithub: (
      input: unknown,
    ) => import("effect").Effect.Effect<unknown, typeof ExternalReferenceError.Type>;
    ResolveCallShareLink: (
      input: unknown,
    ) => import("effect").Effect.Effect<unknown, typeof ExternalReferenceError.Type>;
  }>("TestIntegrationsClient");
  const domainFailure = (error: unknown) => {
    if (Schema.is(ExternalReferenceError)(error)) return error;
    throw error;
  };
  const read = (input: unknown) =>
    Effect.tryPromise({
      try: (signal) => mocks.read(input, signal),
      catch: domainFailure,
    });
  const refresh = (input: unknown) =>
    Effect.tryPromise({
      try: (signal) => mocks.refresh(input, signal),
      catch: domainFailure,
    });
  const runtime = ManagedRuntime.make(
    Layer.succeed(client, {
      ResolveExternalReference: read,
      RefreshExternalReference: refresh,
      SearchLinearIssues: read,
      SearchGithub: read,
      ResolveCallShareLink: read,
    }),
  );
  mocks.dispose = () => runtime.dispose();

  return {
    IntegrationsRPCClient: client,
    ReintersectClientRuntime: runtime,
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

const YOUTUBE_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

const LOOM_URL = "https://www.loom.com/share/0123456789abcdef0123456789abcdef";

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

const requireGithubSearch = (adapter: ExternalReferenceAdapter) => {
  const search = adapter.searchGithubQueryOptions;
  if (!search) throw new Error("GitHub search was not provided");
  return search;
};

beforeEach(() => {
  auth.orgId = "workspace-1";
  auth.memberId = "member-1";
  mocks.provide.mockClear();
  mocks.capture.mockReset();
  mocks.read.mockReset().mockResolvedValue(details);
  mocks.refresh
    .mockReset()
    .mockResolvedValue({ status: "scheduled", syncedAt: new Date(), retryAt: null });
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

describe("the reference miss path", () => {
  it("reads nothing on setup and asks the provider once per reference", async () => {
    const adapter = setup();
    expect(mocks.read).not.toHaveBeenCalled();

    expect(await Promise.all([adapter.resolve(target), adapter.resolve(target)])).toEqual([
      details,
      details,
    ]);
    expect(mocks.read).toHaveBeenCalledTimes(1);

    expect(await adapter.resolve(target)).toEqual(details);
    expect(mocks.read.mock.calls.map(([input]) => input)).toEqual([{ target }]);
  });

  it("keeps no reference details in the browser cache once a resolution settles", async () => {
    const adapter = setup();
    await adapter.resolve(target);

    await vi.waitFor(() =>
      expect(
        queryClient.getQueryCache().findAll({ queryKey: ["externalReferenceResolve"] }),
      ).toEqual([]),
    );
  });

  it("shares one read across concurrent callers and keeps each caller's fragment", async () => {
    const adapter = setup();
    const [first, second] = await Promise.all([
      adapter.resolve({ ...target, url: `${details.url}/old-title?source=copy#comment-one` }),
      adapter.resolve({ ...target, url: `${details.url}/new-title#comment-two` }),
    ]);

    expect(first.url).toBe(`${details.url}#comment-one`);
    expect(second.url).toBe(`${details.url}#comment-two`);
    expect(mocks.read).toHaveBeenCalledTimes(1);
  });

  it("refuses a resolution whose answer lands after the workspace changed", async () => {
    const adapter = setup();
    mocks.read.mockImplementationOnce(() => {
      auth.orgId = "workspace-2";
      return Promise.resolve(details);
    });

    await expect(adapter.resolve(target)).rejects.toThrow("Workspace changed");
    expect(mocks.read).toHaveBeenCalledTimes(1);
  });

  it("refuses details that come back for another provider", async () => {
    const adapter = setup();
    mocks.read.mockResolvedValueOnce({ ...details, provider: "github" });

    await expect(adapter.resolve(target)).rejects.toMatchObject({
      _tag: "ExternalReferenceUnavailable",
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
});

describe("the session resolve cache", () => {
  const page = {
    provider: "web" as const,
    kind: "page" as const,
    identifier: "https://example.com/draft",
    url: "https://example.com/draft",
  };
  const pageDetails = { ...page, title: "A draft", description: null, siteName: "Example" };

  const advance = (milliseconds: number) => vi.setSystemTime(Date.now() + milliseconds);

  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());

  it("keeps a ready reference for 10 minutes before asking again", async () => {
    const adapter = setup();
    await adapter.resolve(target);

    advance(9 * 60_000);
    expect(await adapter.resolve(target)).toEqual(details);
    expect(mocks.read).toHaveBeenCalledTimes(1);

    advance(2 * 60_000);
    expect(await adapter.resolve(target)).toEqual(details);
    expect(mocks.read).toHaveBeenCalledTimes(2);
  });

  it("asks again for a page whose crawl is pending once 30 seconds pass", async () => {
    const adapter = setup();
    mocks.read
      .mockResolvedValueOnce({ ...pageDetails, crawlStatus: "pending" })
      .mockResolvedValueOnce({ ...pageDetails, crawlStatus: "ready" });

    expect(await adapter.resolve(page)).toMatchObject({ crawlStatus: "pending" });
    advance(29_000);
    expect(await adapter.resolve(page)).toMatchObject({ crawlStatus: "pending" });
    expect(mocks.read).toHaveBeenCalledTimes(1);

    advance(2000);
    expect(await adapter.resolve(page)).toMatchObject({ crawlStatus: "ready" });
    expect(mocks.read).toHaveBeenCalledTimes(2);
  });

  it("asks again after a failure once the 5 second backoff passes", async () => {
    const adapter = setup();
    mocks.read.mockRejectedValueOnce(
      new ExternalReferenceUnavailable({ message: "Temporary failure" }),
    );

    await expect(adapter.resolve(target)).rejects.toMatchObject({
      _tag: "ExternalReferenceUnavailable",
    });
    advance(4000);
    await expect(adapter.resolve(target)).rejects.toMatchObject({
      _tag: "ExternalReferenceUnavailable",
    });
    expect(mocks.read).toHaveBeenCalledTimes(1);

    advance(2000);
    expect(await adapter.resolve(target)).toEqual(details);
    expect(mocks.read).toHaveBeenCalledTimes(2);
  });
});

const requireRefresh = (adapter: ExternalReferenceAdapter) => {
  const request = adapter.requestRefresh;
  if (!request) throw new Error("Reference refresh was not provided");
  return request;
};

describe("viewer refreshes", () => {
  it("asks the backend for one scheduled refresh and records no cooldown", async () => {
    const adapter = setup();

    expect(await requireRefresh(adapter)(target)).toBeUndefined();
    expect(mocks.refresh.mock.calls.map(([input]) => input)).toEqual([{ target }]);
    expect(queryClient.getQueryData(["externalReferenceCooldown", adapter.scopeKey()])).toBe(
      undefined,
    );
  });

  it("records a cooling answer's deadline and keeps resolutions off the provider until it passes", async () => {
    const adapter = setup();
    const retryAt = new Date(Date.now() + 60_000);
    mocks.refresh.mockResolvedValueOnce({ status: "cooling", syncedAt: null, retryAt });

    await requireRefresh(adapter)(target);

    expect(
      queryClient.getQueryData(["externalReferenceCooldown", adapter.scopeKey()]),
    ).toMatchObject({ _tag: "ExternalReferenceRateLimited", retryAt: retryAt.getTime() });
    await expect(adapter.resolve(target)).rejects.toMatchObject({
      _tag: "ExternalReferenceRateLimited",
      retryAt: retryAt.getTime(),
    });
    expect(mocks.read).not.toHaveBeenCalled();

    await requireRefresh(adapter)(target);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("records a rate-limited refusal and never rejects into the store", async () => {
    const adapter = setup();
    const failure = new ExternalReferenceRateLimited({
      message: "Linear is temporarily rate limited",
      retryAt: Date.now() + 45_000,
    });
    mocks.refresh.mockRejectedValueOnce(failure);

    expect(await requireRefresh(adapter)(target)).toBeUndefined();
    expect(queryClient.getQueryData(["externalReferenceCooldown", adapter.scopeKey()])).toEqual(
      failure,
    );
  });

  it.each([
    new ExternalReferenceUnavailable({ message: "Temporary failure" }),
    new ExternalReferenceDisconnected({ message: "Reconnect" }),
    new Error("Unexpected defect"),
  ])("swallows $message rather than failing the chip", async (failure) => {
    const adapter = setup();
    mocks.refresh.mockRejectedValueOnce(failure);

    expect(await requireRefresh(adapter)(target)).toBeUndefined();
    expect(queryClient.getQueryData(["externalReferenceCooldown", adapter.scopeKey()])).toBe(
      undefined,
    );
  });

  it("sends one request for concurrent refreshes of the same reference", async () => {
    const adapter = setup();
    const request = requireRefresh(adapter);
    const other = { provider: "linear" as const, identifier: "REI-456" };
    const pending = Promise.withResolvers<RefreshAnswer>();
    mocks.refresh.mockReturnValueOnce(pending.promise);

    const first = request(target);
    const second = request(target);
    expect(second).toBe(first);
    void request(other);

    expect(mocks.refresh.mock.calls.map(([input]) => input)).toEqual([
      { target },
      { target: other },
    ]);
    pending.resolve({ status: "scheduled", syncedAt: null, retryAt: null });
    expect(await Promise.all([first, second])).toEqual([undefined, undefined]);

    await request(target);
    expect(mocks.refresh).toHaveBeenCalledTimes(3);
  });
});

describe("provider cooldowns", () => {
  it("shares one cooldown across searches and resolutions and clears it at the deadline", async () => {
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

  it("separates provider rate limits and recovers from a GitHub reconnection", async () => {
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
    const adapter = setup();
    mocks.read.mockRejectedValueOnce(
      new ExternalReferenceRateLimited({ message: "GitHub limit", retryAt: Date.now() + 60_000 }),
    );
    await expect(adapter.resolve(github)).rejects.toMatchObject({
      _tag: "ExternalReferenceRateLimited",
    });
    expect(await adapter.resolve(target)).toEqual(details);

    mocks.read.mockResolvedValue(githubDetails);
    githubConnection.updatedAt = 2;
    expect((await adapter.resolve(github)).url).toBe(githubDetails.url);
    expect(mocks.read).toHaveBeenCalledTimes(3);
  });
});

describe("workspace settings destinations", () => {
  it("offers workspace recovery only to admins and owners", () => {
    const adapter = setup();
    expect(adapter.settingsHref("linear")).toBe("/settings/workspace/integrations");
    expect(adapter.settingsHref("github")).toBe("/settings/workspace/integrations");
    connections.admin = false;
    expect(adapter.settingsHref("linear")).toBeUndefined();
    expect(adapter.settingsHref("github")).toBeUndefined();
  });

  it("provides a personal connector destination for Linear and GitHub without starting a read", () => {
    const adapter = setup();
    expect(adapter.accountSettingsHref("linear")).toBe("/settings/agents/connectors");
    expect(adapter.accountSettingsHref("github")).toBe("/settings/agents/connectors");
    expect(adapter.accountSettingsHref("granola")).toBeUndefined();
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("captures insertion usage with only the provider, source, display, method and embed", () => {
    const adapter = setup();
    adapter.onReferenceInserted?.({
      provider: "linear",
      source: "search",
      display: "chip",
      url: "https://linear.app/acme/issue/REI-123",
    });
    adapter.onReferenceInserted?.({
      provider: "web",
      source: "paste_url",
      display: "block",
      method: "keyboard",
      url: "https://example.com/post",
    });
    adapter.onReferenceInserted?.({
      provider: "web",
      source: "paste_url",
      display: "chip",
      method: "pointer",
      url: YOUTUBE_URL,
    });

    expect(mocks.capture.mock.calls).toEqual([
      [
        "external_reference_inserted",
        { provider: "linear", source: "search", display: "chip", method: undefined },
      ],
      [
        "external_reference_inserted",
        { provider: "web", source: "paste_url", display: "block", method: "keyboard" },
      ],
      [
        "external_reference_inserted",
        {
          provider: "web",
          source: "paste_url",
          display: "chip",
          method: "pointer",
          embed: "youtube",
        },
      ],
    ]);
  });

  it("counts an embed only for a web reference", () => {
    const adapter = setup();
    adapter.onReferenceInserted?.({
      provider: "github",
      source: "search",
      display: "chip",
      url: YOUTUBE_URL,
    });

    expect(mocks.capture.mock.calls).toEqual([
      [
        "external_reference_inserted",
        { provider: "github", source: "search", display: "chip", method: undefined },
      ],
    ]);
  });

  it("captures a display change with the provider, both displays and a web link's embed", () => {
    const adapter = setup();
    adapter.onReferenceDisplayChanged?.({
      provider: "reintersect",
      from: "chip",
      to: "block",
      url: "https://app.reintersect.com/acme/circles/general",
    });
    adapter.onReferenceDisplayChanged?.({
      provider: "web",
      from: "block",
      to: "chip",
      url: LOOM_URL,
    });

    expect(mocks.capture.mock.calls).toEqual([
      ["reference_display_changed", { provider: "reintersect", from: "chip", to: "block" }],
      ["reference_display_changed", { provider: "web", from: "block", to: "chip", embed: "loom" }],
    ]);
  });

  it("captures a played embed with only its provider", () => {
    const adapter = setup();
    adapter.onReferenceEmbedPlayed?.({ embed: "screenStudio" });

    expect(mocks.capture.mock.calls).toEqual([
      ["reference_embed_played", { embed: "screenStudio" }],
    ]);
  });

  it("captures an opened chip preview with only the provider and surface", () => {
    const adapter = setup();
    adapter.onReferencePreviewOpened?.({ provider: "github", surface: "chip" });

    expect(mocks.capture.mock.calls).toEqual([
      ["reference_preview_opened", { provider: "github", opened_from: "chip" }],
    ]);
  });
});

describe("web and Reintersect references", () => {
  const web = {
    provider: "web" as const,
    kind: "page" as const,
    identifier: "https://example.com/post",
    url: "https://example.com/post",
  };

  const requireParseAppUrl = (adapter: ExternalReferenceAdapter) => {
    const parse = adapter.parseAppUrl;
    if (!parse) throw new Error("App URL parsing was not provided");
    return parse;
  };

  it("scopes web and Reintersect references to the member without an integration", () => {
    const adapter = setup();

    expect(adapter.scopeKey("web")).toBe(JSON.stringify(["workspace-1", "member-1", "web"]));
    expect(adapter.scopeKey("reintersect")).toBe(
      JSON.stringify(["workspace-1", "member-1", "reintersect"]),
    );
    sharedConnection.updatedAt = 2;
    expect(adapter.scopeKey("web")).toBe(JSON.stringify(["workspace-1", "member-1", "web"]));
  });

  it("treats the dashboard and hosted app as its own origins", () => {
    expect(setup().appOrigins).toEqual([
      "https://preview.reintersect.test",
      "https://app.reintersect.com",
    ]);
  });

  it("reads conversations, decisions and agent chats from both app origins", () => {
    const parse = requireParseAppUrl(setup());

    expect(
      parse(new URL("https://preview.reintersect.test/circles/design/conversation/post-1")),
    ).toEqual({
      provider: "reintersect",
      kind: "post",
      identifier: "post-1",
      url: "https://preview.reintersect.test/circles/design/conversation/post-1",
    });
    expect(
      parse(
        new URL("https://app.reintersect.com/circles/design/conversation/post-1#decision-dec-1"),
      ),
    ).toEqual({
      provider: "reintersect",
      kind: "decision",
      identifier: "dec-1",
      postId: "post-1",
      url: "https://app.reintersect.com/circles/design/conversation/post-1#decision-dec-1",
    });
    expect(parse(new URL("https://app.reintersect.com/agents/chat-1"))).toMatchObject({
      provider: "reintersect",
      kind: "agent",
      identifier: "chat-1",
    });
  });

  it("treats the share app and the hosted share host as share origins", () => {
    expect(setup().shareOrigins).toEqual([
      "https://shared.preview.reintersect.test",
      "https://shared.reintersect.com",
    ]);
  });

  it("asks the backend which call a share link names, sending only the link", async () => {
    const adapter = setup();
    const shared = {
      details: {
        provider: "reintersect",
        kind: "call",
        access: "full",
        identifier: "call-1",
        url: "https://app.reintersect.com/circles/design/conversation/post-1/call/call-1/summary?segment=4",
        title: "Pricing",
        description: null,
        postId: "post-1",
        circleId: "circle-1",
      },
      timelineOriginMs: 1_790_000_000_000,
    };
    const url = "https://shared.reintersect.com/call/N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";
    mocks.read.mockResolvedValueOnce(shared);

    expect(await adapter.resolveCallShare?.(`${url}?segment=4`)).toEqual(shared);
    expect(mocks.read.mock.calls.map(([input]) => input)).toEqual([{ url: `${url}?segment=4` }]);
  });

  it("leaves people, circles and other sites to the rest of the paste flow", () => {
    const parse = requireParseAppUrl(setup());

    expect(parse(new URL("https://app.reintersect.com/people/member-2"))).toBeUndefined();
    expect(parse(new URL("https://preview.reintersect.test/circles/design"))).toBeUndefined();
    expect(
      parse(new URL("https://example.com/circles/design/conversation/post-1")),
    ).toBeUndefined();
  });

  it("resolves a web page and records a rate limit against the member's web scope", async () => {
    const adapter = setup();
    const other = {
      ...web,
      identifier: "https://example.com/other",
      url: "https://example.com/other",
    };
    const webDetails = {
      ...web,
      title: "A post",
      description: null,
      siteName: "Example",
    };
    const failure = new ExternalReferenceRateLimited({
      message: "Too many link previews",
      retryAt: Date.now() + 60_000,
    });
    mocks.read.mockResolvedValueOnce(webDetails).mockRejectedValueOnce(failure);

    expect(await adapter.resolve(web)).toMatchObject({ provider: "web", url: web.url });
    await expect(adapter.resolve(other)).rejects.toEqual(failure);
    expect(
      queryClient.getQueryData(["externalReferenceCooldown", adapter.scopeKey("web")]),
    ).toEqual(failure);
    await expect(adapter.resolve(other)).rejects.toEqual(failure);
    expect(mocks.read).toHaveBeenCalledTimes(2);
    expect(await adapter.resolve(target)).toEqual(details);
  });
});

describe("Linear issue search", () => {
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

  it("keeps searches separate and scopes normalized queries to the current member", () => {
    const adapter = setup();
    const search = requireSearch(adapter);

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
    const options = requireSearch(setup())("retries");

    auth.orgId = "workspace-2";
    await expect(queryClient.fetchQuery(options)).rejects.toThrow("Workspace changed");
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("rejects an in-flight result after the workspace changes", async () => {
    const options = requireSearch(setup())("retries");

    mocks.read.mockImplementationOnce(() => {
      auth.orgId = "workspace-2";
      return Promise.resolve({ issues: [details] });
    });
    await expect(queryClient.fetchQuery(options)).rejects.toThrow("Workspace changed");
    expect(queryClient.getQueryData(options.queryKey)).toBeUndefined();
  });

  it("interrupts a canceled search and leaves no reference entries behind", async () => {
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
    expect(queryClient.getQueryCache().findAll({ queryKey: ["externalReferenceResolve"] })).toEqual(
      [],
    );
  });

  it("preserves the missing personal account failure through the real assigned-search wrapper", async () => {
    const failure = new LinearAccountRequired({ message: "Connect your personal Linear account." });
    mocks.read.mockRejectedValue(failure);
    const options = requireSearch(setup())("", "assigned");

    await expect(queryClient.fetchQuery(options)).rejects.toMatchObject({
      _tag: "LinearAccountRequired",
      message: failure.message,
    });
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

describe("GitHub search", () => {
  const answer = {
    repositories: [],
    issues: [],
    pullRequests: [],
    code: { items: [], unavailable: null },
    truncated: false,
  };

  it("sends the trimmed term with its filter and keys the entry by the GitHub scope", async () => {
    const adapter = setup();
    const options = requireGithubSearch(adapter)("  login  ", "issues");
    mocks.read.mockResolvedValueOnce(answer);

    expect(await queryClient.fetchQuery(options)).toEqual(answer);
    expect(mocks.read.mock.calls.map(([input]) => input)).toEqual([
      { query: "login", filter: "issues" },
    ]);
    expect(options).toMatchObject({
      queryKey: ["githubSearch", adapter.scopeKey("github"), "login", "issues"],
      enabled: true,
      staleTime: 30_000,
      gcTime: 120_000,
      retry: false,
    });
  });

  it("enables only the queries the search schema accepts", () => {
    const search = requireGithubSearch(setup());

    expect(search("l").enabled).toBe(false);
    expect(search("a".repeat(201)).enabled).toBe(false);
    expect(search("").enabled).toBe(true);
    expect(search("login", "code").queryKey).not.toEqual(search("login", "repositories").queryKey);
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("separates the GitHub scope from the Linear one and refuses a changed workspace", async () => {
    const adapter = setup();
    expect(requireGithubSearch(adapter)("login").queryKey[1]).not.toBe(
      requireSearch(adapter)("login").queryKey[1],
    );

    const options = requireGithubSearch(adapter)("login");
    githubConnection.updatedAt = 2;
    await expect(queryClient.fetchQuery(options)).rejects.toThrow("Workspace changed");
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("shares the GitHub cooldown with resolutions of the same installation", async () => {
    const adapter = setup();
    const failure = new ExternalReferenceRateLimited({
      message: "GitHub is temporarily rate limited",
      retryAt: Date.now() + 60_000,
    });
    mocks.read.mockRejectedValueOnce(failure);

    await expect(queryClient.fetchQuery(requireGithubSearch(adapter)("login"))).rejects.toEqual(
      failure,
    );
    await expect(queryClient.fetchQuery(requireGithubSearch(adapter)("other"))).rejects.toEqual(
      failure,
    );
    expect(mocks.read).toHaveBeenCalledTimes(1);
    expect(
      queryClient.getQueryData(["externalReferenceCooldown", adapter.scopeKey("github")]),
    ).toEqual(failure);
  });
});
