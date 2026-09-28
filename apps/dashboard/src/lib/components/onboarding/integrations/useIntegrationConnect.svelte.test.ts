import type { IntegrationProviderValue } from "@reintersect/backend/schema";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IntegrationConnectState } from "./useIntegrationConnect.svelte";

interface StubRow {
  provider: string;
  status: string;
  accountLabel: string | null;
}

interface StubTab {
  location: { href: string };
  opener: unknown;
  close: ReturnType<typeof vi.fn>;
}

const stubTab = (): StubTab => ({
  location: { href: "" },
  opener: window,
  close: vi.fn(),
});

const mocks = vi.hoisted(() => ({
  begin: vi.fn(),
  capture: vi.fn(),
  open: vi.fn(),
}));

const query = $state<{ current: StubRow[] }>({ current: [] });

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

vi.mock("@reintersect/zero", () => ({
  queries: { integrations: { workspaceIntegrations: vi.fn() } },
}));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: () => query }));

vi.mock("$lib/effect", () => ({
  eq: { mutationOptions: (options: unknown) => options },
  IntegrationsRPCClient: {},
}));

vi.mock("@tanstack/svelte-query", () => ({
  createMutation: () => ({ mutateAsync: mocks.begin }),
}));

const AUTHORIZE_URL = "https://github.com/login/oauth/authorize?client_id=app";

const activeGithubRow: StubRow = {
  provider: "Github",
  status: "Active",
  accountLabel: "reintersect",
};

const GITHUB_EVENT_PROPERTIES = {
  tool: "github",
  kind: "integration",
  scope: "workspace",
};

const mount = (provider: IntegrationProviderValue = "Github") => {
  const holder: { state?: IntegrationConnectState } = {};
  const cleanup = $effect.root(() => {
    holder.state = new IntegrationConnectState(provider);
  });

  flushSync();
  if (!holder.state) throw new Error("Expected an integration connect state");

  return { cleanup, state: holder.state };
};

beforeEach(() => {
  query.current = [];
  mocks.capture.mockReset();
  mocks.begin.mockReset().mockResolvedValue({ authorizeUrl: AUTHORIZE_URL });
  mocks.open.mockReset().mockImplementation(stubTab);
  vi.stubGlobal("open", mocks.open);
});

describe("IntegrationConnectState", () => {
  it("opens an api key setup without an authorization tab and leaves the connection to the server", () => {
    const setup = vi.fn();
    const { cleanup, state } = mount("Granola");

    state.openSetup(setup);
    query.current = [{ provider: "Granola", status: "Active", accountLabel: "Granola" }];
    flushSync();

    expect(setup).toHaveBeenCalledOnce();
    expect(mocks.open).not.toHaveBeenCalled();
    expect(mocks.begin).not.toHaveBeenCalled();
    expect(state.phase).toBe("idle");
    expect(state.connected?.provider).toBe("Granola");
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("onboarding_tool_connect_clicked", {
      tool: "granola",
      kind: "integration",
      scope: "workspace",
    });
    cleanup();
  });

  it("points the tab it reserved on click at the authorization url", async () => {
    const tab = stubTab();
    mocks.open.mockReturnValue(tab);
    const { cleanup, state } = mount();

    await state.begin();
    flushSync();

    expect(mocks.begin).toHaveBeenCalledExactlyOnceWith("Github");
    expect(mocks.open).toHaveBeenCalledExactlyOnceWith("", "_blank");
    expect(tab.opener).toBeNull();
    expect(tab.location.href).toBe(AUTHORIZE_URL);
    expect(tab.close).not.toHaveBeenCalled();
    expect(state.phase).toBe("waiting");
    expect(state.popupBlocked).toBe(false);
    expect(state.authorizeUrl).toBeNull();
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith(
      "onboarding_tool_connect_clicked",
      GITHUB_EVENT_PROPERTIES,
    );
    cleanup();
  });

  it("keeps the authorization link when the popup is blocked", async () => {
    mocks.open.mockReturnValue(null);
    const { cleanup, state } = mount();

    await state.begin();
    flushSync();

    expect(state.phase).toBe("waiting");
    expect(state.popupBlocked).toBe(true);
    expect(state.authorizeUrl).toBe(AUTHORIZE_URL);
    cleanup();
  });

  it("drops the blocked popup link as soon as the next attempt starts", async () => {
    mocks.open.mockReturnValue(null);
    const { cleanup, state } = mount();

    await state.begin();
    flushSync();
    expect(state.popupBlocked).toBe(true);
    expect(state.authorizeUrl).toBe(AUTHORIZE_URL);

    const tab = stubTab();
    mocks.open.mockReturnValue(tab);
    const pending = state.begin();
    flushSync();

    expect(state.popupBlocked).toBe(false);
    expect(state.authorizeUrl).toBeNull();
    expect(state.phase).toBe("waiting");

    await pending;
    flushSync();

    expect(tab.location.href).toBe(AUTHORIZE_URL);
    cleanup();
  });

  it("closes the reserved tab when the provider cannot be started", async () => {
    const tab = stubTab();
    mocks.open.mockReturnValue(tab);
    mocks.begin.mockRejectedValue(new Error("nope"));
    const { cleanup, state } = mount();

    await state.begin();
    flushSync();

    expect(tab.close).toHaveBeenCalledOnce();
    expect(tab.location.href).toBe("");
    expect(state.phase).toBe("failed");
    expect(mocks.capture).toHaveBeenLastCalledWith("onboarding_tool_connect_failed", {
      ...GITHUB_EVENT_PROPERTIES,
      reason: "begin",
    });

    const retryTab = stubTab();
    mocks.open.mockReturnValue(retryTab);
    mocks.begin.mockResolvedValue({ authorizeUrl: AUTHORIZE_URL });

    await state.begin();
    flushSync();

    expect(mocks.open).toHaveBeenCalledTimes(2);
    expect(retryTab.location.href).toBe(AUTHORIZE_URL);
    expect(state.phase).toBe("waiting");
    expect(state.authorizeUrl).toBeNull();
    expect(state.popupBlocked).toBe(false);
    expect(mocks.capture).toHaveBeenCalledTimes(3);
    expect(mocks.capture).toHaveBeenLastCalledWith(
      "onboarding_tool_connect_clicked",
      GITHUB_EVENT_PROPERTIES,
    );
    cleanup();
  });

  it("settles back to idle when the workspace row turns active", async () => {
    const { cleanup, state } = mount();

    await state.begin();
    flushSync();
    expect(state.phase).toBe("waiting");

    query.current = [activeGithubRow];
    flushSync();

    expect(state.connected).toEqual(activeGithubRow);
    expect(state.phase).toBe("idle");
    expect(mocks.capture).toHaveBeenLastCalledWith(
      "onboarding_tool_connected",
      GITHUB_EVENT_PROPERTIES,
    );

    query.current = [];
    flushSync();
    query.current = [activeGithubRow];
    flushSync();

    expect(mocks.capture).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it("stays quiet about an integration that was already connected on mount", () => {
    query.current = [activeGithubRow];
    const { cleanup, state } = mount();

    expect(state.connected).toEqual(activeGithubRow);
    expect(mocks.capture).not.toHaveBeenCalled();
    cleanup();
  });

  it("ignores another provider and a revoked row", () => {
    query.current = [
      { provider: "Linear", status: "Active", accountLabel: "Reintersect" },
      { provider: "Github", status: "Revoked", accountLabel: "reintersect" },
    ];
    const { cleanup, state } = mount();

    expect(state.connected).toBeNull();
    cleanup();
  });
});
