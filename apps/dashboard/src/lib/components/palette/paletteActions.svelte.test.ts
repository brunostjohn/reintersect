import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePaletteActions } from "./paletteActions.svelte";

interface CircleMembership {
  role: string;
  team: { id: string; emoji: string; name: string; slug: string };
}

interface ManagedCircle {
  emoji: string;
  name: string;
  slug: string;
  visibility: string;
  external: boolean;
}

const mocks = vi.hoisted(() => ({
  goto: vi.fn(),
  openFrom: vi.fn(),
  page: { url: new URL("https://app.test/circles/design"), state: {} as Record<string, unknown> },
}));

const live = $state({
  agents: true,
  memory: true,
  admin: false,
  publicLinks: false,
  activeCircleId: null as string | null,
  conversationsCircleId: null as string | null,
  managed: [] as ManagedCircle[],
  circles: [] as CircleMembership[],
});

vi.mock("@reintersect/zero", () => ({
  queries: { circles: { myCircles: () => "myCircles" } },
}));
vi.mock("$app/navigation", () => ({ goto: mocks.goto }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => `/base${path}` }));
vi.mock("$app/state", () => ({ page: mocks.page }));
vi.mock("$lib/components/composer/useComposerCircles.svelte", () => ({
  useActiveConversationsCircle: () => ({
    get circleId() {
      return live.conversationsCircleId;
    },
  }),
}));
vi.mock("$lib/components/dialogHandoff.svelte", () => ({
  dialogHandoff: { openComposerFromPalette: mocks.openFrom },
}));
vi.mock("$lib/components/passport/data/usePassportEligibility.svelte", () => ({
  usePassportEligibility: () => ({ eligible: false }),
}));
vi.mock("$lib/components/publicLinks/usePublicLinksFlag.svelte", () => ({
  usePublicLinksFlag: () => ({
    get flagValue() {
      return live.publicLinks;
    },
  }),
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({
    get current() {
      return live.circles;
    },
  }),
}));
vi.mock("$lib/hooks", () => ({
  useAgentMemoryFeature: () => ({
    get current() {
      return live.memory;
    },
  }),
  useFeatureFlag: () => ({
    get flagValue() {
      return live.agents;
    },
  }),
  useMemberCircles: () => ({
    get current() {
      return live.managed;
    },
  }),
  useOrgPermissions: () => ({ hasRole: () => live.admin }),
}));
vi.mock("$lib/preferences", () => ({
  useAgentNoun: () => ({ lower: "agent", titlePlural: "Agents" }),
}));
vi.mock("$lib/stores/activeCircle.svelte", () => ({
  useActiveCircle: () => ({
    get circleId() {
      return live.activeCircleId;
    },
  }),
}));

const mount = () => {
  const created: { actions?: ReturnType<typeof usePaletteActions> } = {};
  const dispose = $effect.root(() => {
    created.actions = usePaletteActions();
  });

  flushSync();

  if (!created.actions) throw new Error("actions were not created");

  return { actions: created.actions, dispose };
};

const titles = (actions: ReturnType<typeof usePaletteActions>) =>
  actions.current.map(({ title }) => title);

const find = (actions: ReturnType<typeof usePaletteActions>, title: string) => {
  const action = actions.current.find((candidate) => candidate.title === title);

  if (!action) throw new Error(`missing action ${title}`);

  return action;
};

describe("usePaletteActions", () => {
  beforeEach(() => {
    live.agents = true;
    live.memory = true;
    live.admin = false;
    live.publicLinks = false;
    live.activeCircleId = null;
    live.conversationsCircleId = null;
    live.managed = [];
    live.circles = [];
    mocks.page.url = new URL("https://app.test/circles/design");
    mocks.page.state = {};
  });

  it("lists navigation, creation, and member settings actions", () => {
    const { actions, dispose } = mount();

    expect(titles(actions)).toEqual([
      "Home",
      "Drafts",
      "New agent chat",
      "All agent chats",
      "Settings",
      "Settings → Personal → Profile",
      "Settings → Personal → Notifications",
      "Settings → Personal → Preferences",
      "Settings → Personal → Agents",
      "Settings → Personal → MCP",
      "Settings → Workspace → Emoji",
      "Settings → Workspace → Calls",
      "Settings → Workspace → Referrals",
      "Settings → Developer → API keys",
      "Settings → Agents → Connectors",
      "Settings → Agents → Environment variables",
      "Settings → Agents → Memory",
    ]);
    expect(find(actions, "Home").aliases).toEqual(["notifications", "inbox"]);
    expect(find(actions, "Home").path).toEqual(["Home"]);
    expect(find(actions, "Settings → Personal → Notifications").path).toEqual([
      "Settings",
      "Personal",
      "Notifications",
    ]);
    expect(actions.current.every(({ context }) => context === "Page" || context === "Create")).toBe(
      true,
    );
    expect(find(actions, "Settings").shortcut).toBe("Mod+,");
    expect(actions.current.every(({ key, id }) => key === `action:${id}`)).toBe(true);

    dispose();
  });

  it("hides agent actions and memory when their flags are off", () => {
    live.agents = false;

    const { actions, dispose } = mount();

    expect(titles(actions).filter((title) => title.includes("gent"))).toEqual([]);

    live.agents = true;
    live.memory = false;
    flushSync();

    expect(titles(actions)).toContain("Settings → Agents → Connectors");
    expect(titles(actions)).not.toContain("Settings → Agents → Memory");

    dispose();
  });

  it("adds workspace admin pages, managed circles, and the active circle's settings", () => {
    live.admin = true;
    live.activeCircleId = "circle-1";
    live.managed = [
      { emoji: "🎨", name: "Design", slug: "design", visibility: "public", external: false },
    ];
    live.circles = [
      { role: "admin", team: { id: "circle-1", emoji: "🎨", name: "Design", slug: "design" } },
    ];

    const { actions, dispose } = mount();

    expect(titles(actions)).toEqual(
      expect.arrayContaining([
        "Settings → Workspace → General",
        "Settings → Workspace → Billing",
        "Settings → Workspace → Members",
        "Settings → Your circles → Design",
        "Settings → Circle settings → Design",
      ]),
    );
    expect(find(actions, "Settings → Circle settings → Design").emoji).toBe("🎨");

    live.circles = [
      { role: "member", team: { id: "circle-1", emoji: "🎨", name: "Design", slug: "design" } },
    ];
    flushSync();

    expect(titles(actions)).not.toContain("Settings → Circle settings → Design");

    dispose();
  });

  it("adds both Public links pages while public links are on", () => {
    live.admin = true;

    const { actions, dispose } = mount();

    expect(titles(actions).filter((title) => title.includes("Public links"))).toEqual([]);

    live.publicLinks = true;
    flushSync();

    expect(titles(actions).filter((title) => title.includes("Public links"))).toEqual([
      "Settings → Personal → Public links",
      "Settings → Workspace → Public links",
    ]);

    find(actions, "Settings → Workspace → Public links").run();

    expect(mocks.goto).toHaveBeenLastCalledWith("/settings/workspace/public-links", {
      state: { settingsReturnMeToUrl: "/circles/design" },
    });

    dispose();
  });

  it("navigates with resolve and keeps the settings return target", () => {
    live.activeCircleId = "circle-1";

    const { actions, dispose } = mount();

    find(actions, "Drafts").run();

    expect(mocks.goto).toHaveBeenLastCalledWith("/base/drafts");

    find(actions, "Settings → Personal → Preferences").run();

    expect(mocks.goto).toHaveBeenLastCalledWith("/settings/preferences", {
      state: { settingsReturnMeToUrl: "/circles/design" },
    });

    mocks.page.url = new URL("https://app.test/settings/mcp");
    mocks.page.state = { settingsReturnMeToUrl: "/lists" };
    find(actions, "Settings").run();

    expect(mocks.goto).toHaveBeenLastCalledWith("/settings", {
      state: { settingsReturnMeToUrl: "/lists" },
    });

    dispose();
  });

  it("offers New conversation only inside a conversations-only circle, opening it there", () => {
    live.activeCircleId = "circle-1";

    const { actions, dispose } = mount();

    expect(titles(actions)).not.toContain("New conversation");

    live.conversationsCircleId = "circle-1";
    flushSync();

    expect(titles(actions).slice(0, 3)).toEqual(["Home", "Drafts", "New conversation"]);
    expect(find(actions, "New conversation").shortcut).toBeUndefined();

    find(actions, "New conversation").run();

    expect(mocks.openFrom).toHaveBeenCalledExactlyOnceWith({ circleId: "circle-1" });

    live.conversationsCircleId = null;
    flushSync();

    expect(titles(actions)).not.toContain("New conversation");

    dispose();
  });
});
