import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import { APP_STARTUP_TIMEOUT_MS } from "$lib/stores/appStartup.svelte";
import CircleLayoutHarness from "./CircleLayoutHarness.test.svelte";

interface FlagDelivery {
  readonly identified: boolean;
  readonly flag: boolean | undefined;
}

interface RouteState {
  routeId: string | null;
  params: Readonly<Record<string, string>>;
}

interface RenderOptions {
  readonly composer?: boolean;
  readonly params?: Readonly<Record<string, string>>;
}

const mocks = vi.hoisted(() => {
  const handlers = new Set<() => void>();
  const flags = {
    identified: false,
    loaded: false,
    value: undefined as boolean | undefined,
  };

  return {
    flags,
    handlers,
    goto: vi.fn(),
    pageUrl: new URL("http://localhost/circles/product"),
    posthog: {
      get flagsEndpointWasHit() {
        return flags.loaded;
      },
      _isIdentified: () => flags.identified,
      getFeatureFlagResult: (key: string) =>
        key === "circle-chat" && flags.value !== undefined
          ? { key, enabled: flags.value }
          : undefined,
      onFeatureFlags: (handler: () => void) => {
        handlers.add(handler);

        return () => handlers.delete(handler);
      },
    },
  };
});

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({
  page: {
    get route() {
      return { id: routeState.routeId };
    },
    get params() {
      return routeState.params;
    },
    get url() {
      return mocks.pageUrl;
    },
  },
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$lib/posthog", () => ({ posthog: mocks.posthog }));
vi.mock("$lib/constants", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/constants")>()),
  dev: false,
}));
vi.mock("$lib/components/circlesAll/CircleVisitTracker.svelte", async () => ({
  default: (await import("$lib/components/circlesAll/CircleVisitTrackerStub.test.svelte")).default,
}));
vi.mock("$lib/components/teams", async () => ({
  TeamWrapper: (await import("$lib/components/circleChat/shell/PassthroughProbe.test.svelte"))
    .default,
}));
vi.mock("$lib/components/circleChat/shell", async () => ({
  ...(await import("$lib/components/circleChat/shell/circleViews")),
  ...(await import("$lib/components/circleChat/shell/circleChatSurface.svelte")),
  CircleShell: (await import("$lib/components/circleChat/shell/CircleShellProbe.test.svelte"))
    .default,
  CircleViewPage: (await import("$lib/components/circleChat/shell/CircleViewPageProbe.test.svelte"))
    .default,
}));

const CIRCLE_ROUTE = "/(app)/circles/[slug]";
const CONVERSATION_ROUTE = `${CIRCLE_ROUTE}/conversation/[id]`;

const routeState = $state<RouteState>({ routeId: null, params: {} });
const SESSION = { memberId: "member-me", orgId: "org-1", userId: "user-me" };

const circleKinds = new Map<string, "chat" | "posts">();
const materialized: string[] = [];

const circleRow = (slug: string) => ({
  id: `team-${slug}`,
  slug,
  name: slug,
  emoji: "🌱",
  kind: circleKinds.get(slug) ?? "chat",
  external: false,
  connectPeer: undefined,
  teamMembers: [],
});

const viewFor = (queryName: string | undefined, args: unknown) => {
  const { circleSlug } = (args ?? {}) as { circleSlug?: string };

  if (queryName === "circles.thisCircle" && circleSlug) return circleRow(circleSlug);
  if (queryName === "circles.myCircles") return [];

  return undefined;
};

const fakeZero = {
  clientID: "test",
  context: SESSION,
  current: { preload: vi.fn(() => ({ cleanup: vi.fn(), complete: Promise.resolve() })) },
  destroyView: vi.fn(),
  materialize: (
    _query: unknown,
    _refetch: unknown,
    _options: unknown,
    args: unknown,
    queryName: string | undefined,
  ) => {
    if (queryName !== undefined) materialized.push(queryName);

    return {
      current: viewFor(queryName, args),
      details: { type: "complete" },
      destroy: vi.fn(),
      updateTTL: vi.fn(),
    };
  },
};

const deliverFlags = async ({ identified, flag }: FlagDelivery) => {
  mocks.flags.identified = identified;
  mocks.flags.loaded = true;
  mocks.flags.value = flag;

  for (const handler of mocks.handlers) handler();

  await tick();
};

const pointAt = (routeId: string, params: Readonly<Record<string, string>> = {}) => {
  routeState.routeId = routeId;
  routeState.params = { slug: "product", ...params };
};

const navigate = async (routeId: string, params: Readonly<Record<string, string>> = {}) => {
  pointAt(routeId, params);
  await tick();
};

const renderLayout = async (
  route: string,
  { composer = false, params = {} }: RenderOptions = {},
) => {
  pointAt(route, params);

  const view = render(CircleLayoutHarness, {
    props: { slug: "product", composer },
    context: new Map([[ZERO_CONTEXT_KEY, fakeZero]]),
  });
  await tick();

  return view;
};

const shell = () => screen.queryByTestId("circle-shell");
const viewPage = () => screen.queryByTestId("circle-view-page");
const legacyPage = () => screen.queryByTestId("passthrough");
const routePage = () => screen.queryByTestId("circle-page");

const turnChatOn = () => {
  mocks.flags.identified = true;
  mocks.flags.value = true;
};

beforeEach(() => {
  mocks.flags.identified = false;
  mocks.flags.loaded = false;
  mocks.flags.value = undefined;
  mocks.pageUrl = new URL("http://localhost/circles/product");
  circleKinds.clear();
  materialized.length = 0;
  fakeZero.current.preload.mockClear();
});

afterEach(() => {
  cleanup();
  mocks.handlers.clear();
  vi.useRealTimers();
});

describe("circle layout while the chat flag loads", () => {
  it("holds a Board deep link until the flag resolves on, then redirects to Conversations", async () => {
    await renderLayout(`${CIRCLE_ROUTE}/board`);

    expect(shell()).toBeNull();
    expect(legacyPage()).toBeNull();

    await deliverFlags({ identified: false, flag: true });

    expect(shell()).toBeNull();
    expect(mocks.goto).not.toHaveBeenCalled();

    await deliverFlags({ identified: true, flag: true });

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(
      "/circles/product/conversations?display=board",
      { replaceState: true },
    );
    expect(shell()).toBeNull();
    expect(legacyPage()).toBeNull();
  });

  it("sends a Board deep link to the circle root once the flag resolves off", async () => {
    await renderLayout(`${CIRCLE_ROUTE}/board`);

    expect(mocks.goto).not.toHaveBeenCalled();

    await deliverFlags({ identified: true, flag: false });

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/circles/product", {
      replaceState: true,
    });
    expect(shell()).toBeNull();
  });

  it("redirects a legacy Board URL to Conversations Board display without dropping its state", async () => {
    turnChatOn();
    mocks.pageUrl = new URL(
      "http://localhost/circles/product/board?tab=needsMe&status=doing&c=post-launch#reply-1",
    );

    await renderLayout(`${CIRCLE_ROUTE}/board`);

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(
      "/circles/product/conversations?tab=needsMe&status=doing&c=post-launch&display=board#reply-1",
      { replaceState: true },
    );
    expect(shell()).toBeNull();
  });

  it("redirects a legacy Table URL to Conversations Table display and preserves its state", async () => {
    turnChatOn();
    mocks.pageUrl = new URL(
      "http://localhost/circles/product/table?tab=needsMe&status=doing&c=post-launch#reply-1",
    );

    await renderLayout(`${CIRCLE_ROUTE}/table`);

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(
      "/circles/product/conversations?tab=needsMe&status=doing&c=post-launch&display=table#reply-1",
      { replaceState: true },
    );
    expect(shell()).toBeNull();
  });

  it("keeps posts-only Board URLs on their existing legacy root redirect", async () => {
    circleKinds.set("product", "posts");
    mocks.pageUrl = new URL("http://localhost/circles/product/board?c=post-launch#reply-1");

    await renderLayout(`${CIRCLE_ROUTE}/board`);

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/circles/product", {
      replaceState: true,
    });
    expect(shell()).toBeNull();
  });

  it("treats a flag missing from loaded flags as off", async () => {
    await renderLayout(`${CIRCLE_ROUTE}/conversations`);

    await deliverFlags({ identified: true, flag: undefined });

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/circles/product", {
      replaceState: true,
    });
  });

  it("keeps App streams on the legacy circle page once the flag resolves off", async () => {
    await renderLayout(`${CIRCLE_ROUTE}/app-streams`);

    expect(legacyPage()).toBeNull();
    expect(shell()).toBeNull();

    await deliverFlags({ identified: true, flag: false });

    expect(legacyPage()).not.toBeNull();
    expect(shell()).toBeNull();
    expect(mocks.goto).not.toHaveBeenCalled();
  });

  it("opens App streams in the chat shell once the flag resolves on", async () => {
    await renderLayout(`${CIRCLE_ROUTE}/app-streams`);

    await deliverFlags({ identified: true, flag: true });

    expect(shell()?.getAttribute("data-view")).toBe("apps");
    expect(legacyPage()).toBeNull();
    expect(mocks.goto).not.toHaveBeenCalled();
  });

  it("mounts nothing at the circle root until the flag says which surface it is", async () => {
    await renderLayout(CIRCLE_ROUTE);

    expect(legacyPage()).toBeNull();
    expect(shell()).toBeNull();

    await deliverFlags({ identified: true, flag: false });

    expect(legacyPage()).not.toBeNull();
    expect(shell()).toBeNull();
    expect(mocks.goto).not.toHaveBeenCalled();
  });

  it("mounts the legacy board when the flag still hasn't loaded by the startup timeout", async () => {
    vi.useFakeTimers();

    await renderLayout(CIRCLE_ROUTE);

    expect(legacyPage()).toBeNull();

    vi.advanceTimersByTime(APP_STARTUP_TIMEOUT_MS);
    await tick();

    expect(legacyPage()).not.toBeNull();
    expect(shell()).toBeNull();

    await deliverFlags({ identified: true, flag: true });

    expect(legacyPage()).not.toBeNull();
    expect(shell()).toBeNull();
  });
});

describe("circle layout switching circles", () => {
  it("drops the reply target and staged attachments of the circle it leaves", async () => {
    turnChatOn();

    const view = await renderLayout(CIRCLE_ROUTE, { composer: true });

    await fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    await fireEvent.click(screen.getByRole("button", { name: "Attach" }));

    expect(screen.getByTestId("reply-target").textContent).toContain("message-in-product");
    expect(screen.getByTestId("staged-attachments").textContent).toContain("1");

    await view.rerender({ slug: "design", composer: true });
    await tick();

    expect(shell()?.getAttribute("data-slug")).toBe("design");
    expect(screen.getByTestId("reply-target").textContent).toBe("");
    expect(screen.getByTestId("staged-attachments").textContent).toContain("0");
  });
});

describe("circle layout on a canonical conversation", () => {
  it("opens the conversation's pane inside the circle chat", async () => {
    turnChatOn();

    await renderLayout(CONVERSATION_ROUTE, { params: { id: "post-launch" } });

    expect(shell()?.getAttribute("data-view")).toBe("chat");
    expect(shell()?.getAttribute("data-conversation")).toBe("post-launch");
    expect(viewPage()?.getAttribute("data-view")).toBe("chat");
    expect(viewPage()?.getAttribute("data-conversation")).toBe("post-launch");
    expect(legacyPage()).toBeNull();
    expect(mocks.goto).not.toHaveBeenCalled();
  });

  it("mounts nothing until the flag says which surface it is", async () => {
    await renderLayout(CONVERSATION_ROUTE, { params: { id: "post-launch" } });

    expect(routePage()).toBeNull();
    expect(shell()).toBeNull();
    expect(legacyPage()).toBeNull();
  });

  it("renders the legacy conversation page on its own once the flag resolves off", async () => {
    await renderLayout(CONVERSATION_ROUTE, { params: { id: "post-launch" } });

    await deliverFlags({ identified: true, flag: false });

    expect(routePage()).not.toBeNull();
    expect(legacyPage()).toBeNull();
    expect(shell()).toBeNull();
    expect(mocks.goto).not.toHaveBeenCalled();
  });

  it("renders a posts-only circle's conversation from its circle row without the flag", async () => {
    circleKinds.set("product", "posts");

    await renderLayout(CONVERSATION_ROUTE, { params: { id: "post-launch" } });

    expect(routePage()).not.toBeNull();
    expect(legacyPage()).toBeNull();
    expect(shell()).toBeNull();
    expect(fakeZero.current.preload).not.toHaveBeenCalled();
  });

  it("warms the conversation's post while the surface is still pending", async () => {
    await renderLayout(CONVERSATION_ROUTE, { params: { id: "post-launch" } });

    expect(routePage()).toBeNull();
    expect(fakeZero.current.preload).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ args: { postId: "post-launch" } }),
      { ttl: "1m" },
    );
  });

  it("chooses the surface from the circle row, not the chat membership", async () => {
    turnChatOn();

    await renderLayout(CONVERSATION_ROUTE, { params: { id: "post-launch" } });

    expect(shell()?.getAttribute("data-view")).toBe("chat");
    expect(materialized).toContain("circles.thisCircle");
    expect(materialized).not.toContain("circleChat.membership");
  });
});

describe("circle layout switching views", () => {
  it("keeps one shell and the composer state across Chat and Conversations", async () => {
    turnChatOn();

    await renderLayout(CIRCLE_ROUTE, { composer: true });

    const mounted = shell();

    await fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    await fireEvent.click(screen.getByRole("button", { name: "Attach" }));

    await navigate(CONVERSATION_ROUTE, { id: "post-launch" });

    expect(shell()).toBe(mounted);
    expect(shell()?.getAttribute("data-conversation")).toBe("post-launch");

    await navigate(CONVERSATION_ROUTE, { id: "post-pricing" });

    expect(shell()).toBe(mounted);
    expect(shell()?.getAttribute("data-conversation")).toBe("post-pricing");

    await navigate(`${CIRCLE_ROUTE}/conversations`);

    expect(shell()).toBe(mounted);
    expect(shell()?.getAttribute("data-view")).toBe("conversations");
    expect(shell()?.hasAttribute("data-conversation")).toBe(false);
    expect(viewPage()?.getAttribute("data-view")).toBe("conversations");
    expect(screen.getByTestId("reply-target").textContent).toContain("message-in-product");
    expect(screen.getByTestId("staged-attachments").textContent).toContain("1");
  });
});
