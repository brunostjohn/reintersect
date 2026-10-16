import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { goto } from "$app/navigation";
import CircleActionsTest from "./CircleActions.test.svelte";

interface StoryQuery {
  readonly name: string;
}

interface Fixture {
  circle: { id: string; visibility: "private" | "public"; external: boolean };
  connection: { connectionId: string; role: "host" | "peer" } | undefined;
  admin: boolean;
  connectFlag: boolean;
  pinsFull: boolean;
}

const fixture = vi.hoisted(
  (): Fixture => ({
    circle: { id: "team-1", visibility: "private", external: false },
    connection: undefined,
    admin: true,
    connectFlag: true,
    pinsFull: false,
  }),
);

vi.mock("$app/navigation", () => ({ goto: vi.fn(), preloadCode: vi.fn(() => Promise.resolve()) }));

vi.mock("$app/state", () => ({ page: { url: new URL("https://app.test/circles/product") } }));

vi.mock("@reintersect/zero-svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/zero-svelte")>()),
  usePrefetch: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  queries: {
    circles: {
      thisCircle: (args: unknown) => ({ name: "circles.thisCircle", args }),
      meMember: (args: unknown) => ({ name: "circles.meMember", args }),
    },
    connect: { forCircle: (args: unknown) => ({ name: "connect.forCircle", args }) },
  },
  mutators: {
    teamMember: {
      setNotificationMode: (args: unknown) => ({ args }),
      leave: (args: unknown) => ({ args }),
    },
    circleMembership: { join: (args: unknown) => ({ args }) },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => StoryQuery | undefined) => ({
    get current() {
      if (query()?.name === "circles.meMember") return { joinedAt: 1 };

      return query()?.name === "connect.forCircle" ? fixture.connection : fixture.circle;
    },
    get notFound() {
      return query()?.name === "connect.forCircle" && fixture.connection === undefined;
    },
  }),
  useZeroMutation: () => ({ isPending: false, mutate: vi.fn() }),
}));

vi.mock("$lib/components/circlesAll/circlePins.svelte", () => ({
  useCirclePins: () => ({
    isFull: (teamId: string) => teamId === fixture.circle.id && fixture.pinsFull,
    isPinned: () => false,
    isPending: () => false,
    canMove: () => false,
    pin: vi.fn(),
    unpin: vi.fn(),
    move: vi.fn(),
  }),
}));

vi.mock("$lib/hooks", () => ({
  useAgentMemoryFeature: () => ({ current: true }),
  useCirclePermissions: () => ({
    hasRole: (roles: readonly string[]) => roles.includes(fixture.admin ? "admin" : "member"),
  }),
}));

vi.mock("$lib/components/connect/useConnectFlag.svelte", () => ({
  useConnectFlag: () => ({ flagValue: fixture.connectFlag }),
}));

vi.mock("$lib/prefetches/settings/useSettingsRoutePrefetch.svelte", () => ({
  useSettingsRoutePrefetch: () => undefined,
}));
vi.mock("$lib/prefetches/useCircleMembersPrefetchIntent.svelte", () => ({
  useCircleMembersPrefetchIntent: () => ({ active: false, attach: () => () => undefined }),
}));

vi.mock("$lib/components/favourites/useFavourites.svelte", () => ({
  useFavourites: () => ({
    isFavourited: () => false,
    isTogglePending: () => false,
    canMove: () => false,
    toggle: vi.fn(),
    move: vi.fn(),
  }),
}));

const menuItem = (name: string) => screen.queryByRole("menuitem", { name });

const addConnection = () => menuItem(m.circles_actions_add_connection());

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  fixture.circle = { id: "team-1", visibility: "private", external: false };
  fixture.connection = undefined;
  fixture.admin = true;
  fixture.connectFlag = true;
  fixture.pinsFull = false;
});

describe("CircleActions", () => {
  it.each([
    { external: false, full: false },
    { external: false, full: true },
    { external: true, full: false },
    { external: true, full: true },
  ])(
    "uses the target circle's pin capacity (external=$external, full=$full)",
    async ({ external, full }) => {
      fixture.circle.external = external;
      fixture.pinsFull = full;
      render(CircleActionsTest, { props: { menu: "dropdown" } });

      const pin = await screen.findByRole("menuitem", {
        name: new RegExp(m.circles_actions_pin()),
      });

      expect(pin.getAttribute("aria-disabled") === "true").toBe(full);
      expect(screen.queryByText(m.circles_actions_pins_full()) !== null).toBe(full);
    },
  );

  it("keeps circle settings but hides app creation for members", async () => {
    fixture.admin = false;
    render(CircleActionsTest, { props: { menu: "dropdown" } });

    expect(
      await screen.findByRole("menuitem", { name: m.circles_actions_circle_settings() }),
    ).toBeTruthy();
    expect(menuItem(m.circles_apps_empty_add())).toBeNull();
  });

  it.each([
    [m.circles_actions_circle_settings(), "/settings/circle/product"],
    ["Add an app stream", "/settings/circle/product/webhooks?new=1"],
  ])("dismisses the owning navigation before %s", async (label, destination) => {
    const onNavigate = vi.fn();
    render(CircleActionsTest, { props: { menu: "dropdown", onNavigate } });

    await fireEvent.click(await screen.findByRole("menuitem", { name: label }));

    expect(onNavigate).toHaveBeenCalledOnce();
    expect(goto).toHaveBeenCalledWith(destination, {
      state: { settingsReturnMeToUrl: "/circles/product" },
    });
    expect(onNavigate.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(goto).mock.invocationCallOrder[0],
    );
  });

  it.each<"dropdown" | "contextMenu">(["dropdown", "contextMenu"])(
    "offers no memory entry in the %s while the memory feature is on",
    async (menu) => {
      render(CircleActionsTest, { props: { menu } });

      expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
      expect(menuItem("Circle settings")).toBeTruthy();
      expect(menuItem("Edit circle")).toBeNull();
      expect(menuItem("Add members")).toBeTruthy();
      expect(menuItem("Leave circle")).toBeTruthy();
      expect(menuItem("Circle memory")).toBeNull();
      expect(screen.queryByText("Circle memory")).toBeNull();
    },
  );

  it.each<"dropdown" | "contextMenu">(["dropdown", "contextMenu"])(
    "opens a new connection from the %s of an unconnected external circle",
    async (menu) => {
      const onConnectRequest = vi.fn();
      fixture.circle = { ...fixture.circle, external: true };

      render(CircleActionsTest, { props: { menu, onConnectRequest } });
      await fireEvent.click(
        await screen.findByRole("menuitem", { name: m.circles_actions_add_connection() }),
      );

      expect(onConnectRequest).toHaveBeenCalledExactlyOnceWith(undefined);
    },
  );

  it("invites another peer into the connection this workspace hosts", async () => {
    const onConnectRequest = vi.fn();
    fixture.circle = { ...fixture.circle, external: true };
    fixture.connection = { connectionId: "connection-1", role: "host" };

    render(CircleActionsTest, { props: { menu: "dropdown", onConnectRequest } });
    await fireEvent.click(
      await screen.findByRole("menuitem", { name: m.circles_actions_add_connection() }),
    );

    expect(onConnectRequest).toHaveBeenCalledExactlyOnceWith("connection-1");
  });

  it.each([
    {
      reason: "a circle that is not external",
      setup: () => undefined,
    },
    {
      reason: "a mirrored copy of another workspace's circle",
      setup: () => {
        fixture.circle = { ...fixture.circle, external: true };
        fixture.connection = { connectionId: "connection-1", role: "peer" };
      },
    },
    {
      reason: "a member who cannot manage the circle",
      setup: () => {
        fixture.circle = { ...fixture.circle, external: true };
        fixture.admin = false;
      },
    },
    {
      reason: "a workspace without Connect",
      setup: () => {
        fixture.circle = { ...fixture.circle, external: true };
        fixture.connectFlag = false;
      },
    },
  ])("hides Add connection for $reason", async ({ setup }) => {
    setup();

    render(CircleActionsTest, { props: { menu: "dropdown", onConnectRequest: vi.fn() } });

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(addConnection()).toBeNull();
  });

  it("hides Add connection when the host offers no way to open the dialog", async () => {
    fixture.circle = { ...fixture.circle, external: true };

    render(CircleActionsTest, { props: { menu: "dropdown" } });

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(addConnection()).toBeNull();
  });
});
