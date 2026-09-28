import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSettingsReturnNavigation } from "./useSettingsReturnNavigation";

interface Navigation {
  from: { url: URL; route: { id: string } } | null;
  to: { url: URL };
  type: string;
}

const mocks = vi.hoisted(() => ({
  afterNavigate: vi.fn<(callback: (navigation: Navigation) => void) => void>(),
  replaceState: vi.fn(),
  page: { state: {} as App.PageState },
}));

vi.mock("$app/navigation", () => mocks);
vi.mock("$app/state", () => ({ page: mocks.page }));

const storage = new Map<string, string>();
const navigate = (navigation: Navigation) => mocks.afterNavigate.mock.calls[0][0](navigation);
const target = (path: string) => ({ url: new URL(path, "https://app.test") });
const source = (path: string) => ({ ...target(path), route: { id: "/(app)/agents/new" } });

beforeEach(() => {
  vi.clearAllMocks();
  storage.clear();
  mocks.page.state = {};
  mocks.replaceState.mockImplementation((_url, state) => {
    mocks.page.state = state;
  });
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  useSettingsReturnNavigation();
});

describe("settings return navigation", () => {
  it.each(["/settings/agents", "/settings/workspace/emoji", "/settings/circle/design/emoji"])(
    "captures the full origin when a plain link opens %s",
    (path) => {
      navigate({ from: source("/agents/new?model=one#draft"), to: target(path), type: "link" });

      expect(mocks.page.state.settingsReturnMeToUrl).toBe("/agents/new?model=one#draft");
    },
  );

  it("preserves the origin through settings links that omit page state", () => {
    navigate({ from: source("/agents/new"), to: target("/settings/agents"), type: "link" });
    mocks.page.state = {};
    navigate({ from: source("/settings/agents"), to: target("/settings"), type: "link" });

    expect(mocks.page.state.settingsReturnMeToUrl).toBe("/agents/new");
  });

  it.each(["connected=github", "reason=integration-rejected&provider=linear"])(
    "restores the origin after a full OAuth return with %s",
    (query) => {
      navigate({ from: source("/agents/new"), to: target("/settings/agents"), type: "link" });
      mocks.page.state = {};
      useSettingsReturnNavigation();
      navigate({ from: null, to: target(`/settings/agents/connectors?${query}`), type: "enter" });

      expect(mocks.replaceState).toHaveBeenLastCalledWith("", {
        settingsReturnMeToUrl: "/agents/new",
      });
    },
  );

  it("clears the saved origin after returning to the app", () => {
    navigate({ from: source("/agents/new"), to: target("/settings/agents"), type: "link" });
    navigate({ from: source("/settings/agents"), to: target("/agents/new"), type: "goto" });
    mocks.page.state = {};
    navigate({ from: null, to: target("/settings"), type: "enter" });

    expect(mocks.page.state.settingsReturnMeToUrl).toBeUndefined();
    expect(storage.size).toBe(0);
  });

  it("keeps the history entry's own origin during browser back", () => {
    mocks.page.state = { settingsReturnMeToUrl: "/circles/design#reply" };
    navigate({ from: source("/agents/new"), to: target("/settings"), type: "popstate" });

    expect(mocks.page.state.settingsReturnMeToUrl).toBe("/circles/design#reply");
  });

  it.each([
    "https://evil.test",
    "//evil.test",
    "https://app.test//evil.test",
    "javascript:alert(1)",
    "/settings/profile",
  ])("rejects an unsafe or recursive destination: %s", (returnTo) => {
    mocks.page.state = { settingsReturnMeToUrl: returnTo };
    navigate({ from: null, to: target("/settings"), type: "enter" });

    expect(mocks.page.state.settingsReturnMeToUrl).toBeUndefined();
  });

  it("still captures the origin when browser storage is blocked", () => {
    vi.stubGlobal("sessionStorage", {
      setItem: () => {
        throw new Error("blocked");
      },
    });
    navigate({ from: source("/agents/new"), to: target("/settings/agents"), type: "link" });

    expect(mocks.page.state.settingsReturnMeToUrl).toBe("/agents/new");
  });
});
