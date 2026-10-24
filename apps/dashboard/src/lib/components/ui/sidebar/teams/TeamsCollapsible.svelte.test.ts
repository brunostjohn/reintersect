import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { ComponentProps } from "svelte";
import type TeamsCollapsible from "./TeamsCollapsible.svelte";
import { m } from "@reintersect/copy/messages";
import { cleanup, render, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, type Mock, test, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import { PREFETCH_INTENT_REST_MS } from "$lib/prefetches/usePrefetchIntent.svelte";
import { readStateFixture, teamHeadFixture } from "$lib/story/turnStateFixtures";
import TeamsCollapsibleHarness from "./TeamsCollapsibleHarness.test.svelte";
import TeamsCollapsiblePlayground from "./TeamsCollapsiblePlayground.svelte";

type RowProps = ComponentProps<typeof TeamsCollapsible>;
type AmbientActivityRows = NonNullable<
  QueryResultType<typeof queries.circles.unseenActivityByPost>
>;

vi.mock("$app/navigation", () => ({ goto: vi.fn(), preloadCode: vi.fn() }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({
  navigating: { to: null },
  page: { url: new URL("http://localhost/"), state: {} },
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

const SESSION = { memberId: "member-me", orgId: "org-1", userId: "user-me" };

const TEAM = {
  id: "team-1",
  createdAt: 1,
  name: "Product",
  slug: "product",
  emoji: "🌱",
  description: null,
  image: null,
  imageTransformedAt: null,
  visibility: "public",
  joinPolicy: "open",
  external: false,
  agentLevel: null,
  orgId: SESSION.orgId,
  kind: "posts",
  messageBoardActivity: undefined,
  ...teamHeadFixture({ id: "team-1", postCount: 1, eventCount: 1, createdAt: 1 }),
} satisfies RowProps["team"];

const ROW_PROPS = {
  isOwner: false,
  lastSeenActivityId: null,
  chatReadEntryId: null,
  notificationCount: 0,
  notificationMode: "all",
  notificationsMutedAt: null,
  notificationsMutedUntil: null,
  team: TEAM,
} satisfies RowProps;

const unseenActivityRows = (teamId: string): AmbientActivityRows => {
  const postId = `post-${teamId}`;
  const activityId = `activity-${teamId}`;

  return [
    {
      id: `feed-${teamId}`,
      teamId,
      postId,
      sortPath: "00000000",
      activitySortPath: activityId,
      subscribers: undefined,
      activity: {
        id: activityId,
        createdAt: 1,
        teamId,
        postId,
        replyId: null,
        actorId: "member-other",
      },
    },
  ];
};

const materializedCircleQueryResult = (
  queryName: string | undefined,
  queryArgs: { teamId?: string; teamSlug?: string } | undefined,
) => {
  if (queryName === "circles.unseenActivityByPost") {
    return unseenActivityRows(queryArgs?.teamId ?? TEAM.id);
  }
  if (queryName === "circles.meMember") {
    return { teamId: TEAM.id, ...readStateFixture({ id: "team-member-1" }), role: "member" };
  }
};

interface ObserverRecord {
  callback: IntersectionObserverCallback;
  target: Element | undefined;
  disconnect: Mock<() => void>;
}

const observers: ObserverRecord[] = [];

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      disconnect() {}
    },
  );
  observers.length = 0;
  vi.stubGlobal(
    "IntersectionObserver",
    class RecordingIntersectionObserver {
      readonly record: ObserverRecord;

      constructor(callback: IntersectionObserverCallback) {
        this.record = { callback, target: undefined, disconnect: vi.fn() };
        observers.push(this.record);
      }

      observe(target: Element) {
        this.record.target = target;
      }

      disconnect() {
        this.record.disconnect();
      }
    },
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const setup = async (overrides: Partial<RowProps> = {}, mobile = false) => {
  const sidebar = $state({
    open: true,
    openMobile: mobile,
    isMobile: mobile,
    state: "expanded",
    setOpenMobile: vi.fn(),
  });
  const circlePrefetches: Array<{ cleanup: Mock<() => void> }> = [];
  const materializedQueryNames: string[] = [];
  const preload = vi.fn((query: { query: { queryName: string } }) => {
    const handle = { cleanup: vi.fn(), complete: Promise.resolve() };
    if (query.query.queryName === "circles.thisCircle") circlePrefetches.push(handle);

    return handle;
  });
  const context = new Map<unknown, unknown>([
    [AUTH_CTX_KEY, SESSION],
    [Symbol.for("scn-sidebar"), sidebar],
    [
      ZERO_CONTEXT_KEY,
      {
        clientID: "test",
        context: SESSION,
        current: { preload },
        destroyView: vi.fn(),
        materialize: (
          _query: unknown,
          _refetch: unknown,
          _options: unknown,
          queryArgs: { teamId?: string; teamSlug?: string } | undefined,
          queryName: string | undefined,
        ) => {
          if (queryName) materializedQueryNames.push(queryName);

          return {
            current: materializedCircleQueryResult(queryName, queryArgs),
            details: { type: "complete" },
            destroy: vi.fn(),
            updateTTL: vi.fn(),
          };
        },
      },
    ],
  ]);
  const rowProps = { ...ROW_PROPS, ...overrides };
  const view = render(TeamsCollapsibleHarness, { props: { rowProps }, context });
  await tick();

  const observer = observers.find(({ target }) => target?.matches("li"));
  if (!observer?.target) throw new Error("Expected a circle row observer");

  const intersect = async (visible: boolean, ratio = visible ? 1 : 0) => {
    observer.callback(
      [
        {
          target: observer.target,
          isIntersecting: visible,
          intersectionRatio: ratio,
        } as IntersectionObserverEntry,
      ],
      {} as IntersectionObserver,
    );
    await tick();
  };
  const activePrefetches = () =>
    circlePrefetches.filter((handle) => handle.cleanup.mock.calls.length === 0);
  const rowBody = () => {
    const body = view
      .getByTestId("circleButton")
      .closest<HTMLElement>('[data-sidebar="menu-item"]');
    if (body === null) throw new Error("Expected a circle row body");

    return body;
  };

  return {
    activePrefetches,
    circlePrefetches,
    intersect,
    materializedQueryNames,
    observer,
    rowBody,
    rowProps,
    sidebar,
    view,
  };
};

test("warms a visible unread circle and releases it when it leaves the viewport", async () => {
  const fixture = await setup({ notificationCount: 2 });
  expect(
    fixture.view.getByTestId("circleButton").closest("li")?.getAttribute("data-sidebar-unread"),
  ).toBe("true");
  expect(fixture.activePrefetches()).toHaveLength(0);

  await fixture.intersect(true, 0);
  expect(fixture.activePrefetches()).toHaveLength(0);
  await fixture.intersect(true);
  expect(fixture.activePrefetches()).toHaveLength(1);
  await fixture.intersect(false);
  expect(fixture.activePrefetches()).toHaveLength(0);
});

test("warms an ambient-activity circle without a numeric count", async () => {
  const fixture = await setup({
    team: {
      ...TEAM,
      messageBoardActivity: {
        id: "activity-1",
        teamId: TEAM.id,
        postId: "post-1",
        replyId: null,
        actorId: "member-other",
        createdAt: 1,
      },
    },
  });
  await fixture.intersect(true);

  expect(fixture.view.getByText("New activity")).toBeTruthy();
  expect(
    fixture.view.getByTestId("circleButton").closest("li")?.getAttribute("data-sidebar-ambient"),
  ).toBe("true");
  expect(fixture.activePrefetches()).toHaveLength(1);
});

test("warms circle entry data on intent, not while warming visible activity", async () => {
  const fixture = await setup({ notificationCount: 2 });
  await fixture.intersect(true);

  expect(fixture.materializedQueryNames).not.toContain("circles.meMember");

  fixture.view
    .getByTestId("circleButton")
    .dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  await tick();

  expect(fixture.materializedQueryNames).toContain("circles.meMember");
});

test.each([
  { name: "read", overrides: {} },
  { name: "muted", overrides: { notificationCount: 2, notificationsMutedAt: 1 } },
])("does not automatically warm a visible $name circle", async ({ overrides }) => {
  const fixture = await setup(overrides);
  await fixture.intersect(true);

  expect(fixture.activePrefetches()).toHaveLength(0);
});

test.each([
  { name: "unread activity", overrides: { notificationCount: 2, notificationsMutedAt: 1 } },
  { name: "nothing new", overrides: { notificationsMutedAt: 1 } },
])("puts a crossed bell in the badge slot of a muted circle with $name", async ({ overrides }) => {
  const fixture = await setup(overrides);
  const badges = fixture.rowBody().querySelectorAll('[data-sidebar="menu-badge"]');

  expect(badges).toHaveLength(1);
  expect(badges[0]?.textContent?.trim()).toBe("");
  expect(
    within(fixture.rowBody()).getByLabelText(m.common_status_notifications_muted()),
  ).toBeTruthy();
  expect(fixture.view.queryByText(m.common_labels_new_activity())).toBeNull();
});

test("brings the count back once a timed mute has run out", async () => {
  const fixture = await setup({
    notificationCount: 2,
    notificationsMutedAt: 1,
    notificationsMutedUntil: 2,
  });
  const badge = fixture.rowBody().querySelector('[data-sidebar="menu-badge"]');

  expect(badge?.textContent?.trim()).toBe("2");
  expect(fixture.view.queryByLabelText(m.common_status_notifications_muted())).toBeNull();
});

test.each([false, true])(
  "releases activity warming when the sidebar closes (mobile=%s)",
  async (mobile) => {
    const fixture = await setup({ notificationCount: 2 }, mobile);
    await fixture.intersect(true);
    expect(fixture.activePrefetches()).toHaveLength(1);

    if (mobile) fixture.sidebar.openMobile = false;
    else fixture.sidebar.open = false;
    await tick();
    expect(fixture.activePrefetches()).toHaveLength(0);

    if (mobile) fixture.sidebar.openMobile = true;
    else fixture.sidebar.open = true;
    await tick();
    expect(fixture.activePrefetches()).toHaveLength(1);
  },
);

test("responds to arriving activity without restarting an already warm circle", async () => {
  const fixture = await setup();
  await fixture.intersect(true);
  expect(fixture.activePrefetches()).toHaveLength(0);

  await fixture.view.rerender({ rowProps: { ...fixture.rowProps, notificationCount: 2 } });
  expect(fixture.activePrefetches()).toHaveLength(1);
  await fixture.view.rerender({ rowProps: { ...fixture.rowProps, notificationCount: 3 } });
  expect(fixture.circlePrefetches).toHaveLength(1);
});

test.each([
  { name: "a resting pointer", enter: "pointermove", exit: "pointerleave", pointerType: "mouse" },
  { name: "focus", enter: "focusin", exit: "focusout", pointerType: "mouse" },
  { name: "a touch press", enter: "pointerdown", exit: "pointerup", pointerType: "touch" },
])(
  "preserves intent from $name independently of activity visibility",
  async ({ enter, exit, pointerType }) => {
    vi.useFakeTimers();
    const fixture = await setup({ notificationCount: 2 });
    const body = fixture.rowBody();

    const dispatch = (type: string) => {
      const event = new Event(type, { cancelable: true });
      Object.defineProperties(event, {
        pointerType: { value: pointerType },
        isPrimary: { value: true },
        button: { value: 0 },
        movementX: { value: 3 },
        movementY: { value: 0 },
      });
      body.dispatchEvent(event);
    };

    dispatch(enter);
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
    await tick();
    expect(fixture.activePrefetches()).toHaveLength(1);
    await fixture.intersect(true);
    await fixture.view.rerender({ rowProps: { ...fixture.rowProps, notificationCount: 0 } });
    await fixture.intersect(false);
    expect(fixture.circlePrefetches).toHaveLength(1);
    expect(fixture.activePrefetches()).toHaveLength(1);

    dispatch(exit);
    await tick();
    expect(fixture.activePrefetches()).toHaveLength(0);
  },
);

test("disconnects visibility observation and prefetch ownership on unmount", async () => {
  const fixture = await setup({ notificationCount: 2 });
  await fixture.intersect(true);
  fixture.view.unmount();
  await tick();

  expect(fixture.observer.disconnect).toHaveBeenCalledOnce();
  expect(fixture.activePrefetches()).toHaveLength(0);
});

test.each(["populated", "loading", "error", "empty"] as const)(
  "renders the %s story with its own contexts",
  async (state) => {
    const view = render(TeamsCollapsiblePlayground, { state });
    await tick();

    expect(view.getByText("Circles")).toBeTruthy();
  },
);

test("shows the ambient activity dot on the populated Design circle", async () => {
  const view = render(TeamsCollapsiblePlayground, { state: "populated" });
  await tick();

  const designCircle = view.container.querySelector('[data-sidebar-activity="circle:design-0"]');
  expect(designCircle?.getAttribute("data-sidebar-ambient")).toBe("true");
  expect(designCircle?.textContent).toContain(m.common_labels_new_activity());
});

const HOST_PEER = {
  id: "peer-host",
  kind: "reintersect",
  role: "host",
  status: "active",
  statusReason: null,
  displayName: "Reintersect",
  avatarUrl: null,
  organizationId: null,
  joinedAt: null,
  disconnectedAt: null,
  updatedAt: 1,
};

const renderExternalRow = async (peers: ReadonlyArray<object> | undefined) => {
  const sidebar = { open: true, openMobile: false, isMobile: false, setOpenMobile: vi.fn() };
  const ownPeer = peers === undefined ? undefined : { ...HOST_PEER, connection: { peers } };
  const context = new Map<unknown, unknown>([
    [AUTH_CTX_KEY, SESSION],
    [Symbol.for("scn-sidebar"), sidebar],
    [
      ZERO_CONTEXT_KEY,
      {
        clientID: "test",
        context: SESSION,
        current: { preload: vi.fn(() => ({ cleanup: vi.fn(), complete: Promise.resolve() })) },
        destroyView: vi.fn(),
        materialize: (
          _query: unknown,
          _refetch: unknown,
          _options: unknown,
          args: { teamId?: string; teamSlug?: string } | undefined,
          queryName: string | undefined,
        ) => {
          const current =
            queryName === "connect.forCircle"
              ? ownPeer
              : materializedCircleQueryResult(queryName, args);

          return {
            current,
            details: { type: "complete" },
            destroy: vi.fn(),
            updateTTL: vi.fn(),
          };
        },
      },
    ],
  ]);
  const rowProps = { ...ROW_PROPS, team: { ...TEAM, external: true } };
  const view = render(TeamsCollapsibleHarness, { props: { rowProps }, context });
  await tick();

  return view.getByTestId("circleButton").textContent ?? "";
};

test("an external row without a passed peer takes the counterpart from its own connection", async () => {
  const slack = { ...HOST_PEER, id: "peer-slack", kind: "slack", role: "peer", joinedAt: 1 };
  const text = await renderExternalRow([HOST_PEER, { ...slack, displayName: "Rocicorp" }]);

  expect(text).toContain("Rocicorp");
  expect(text).not.toContain(m.connect_sidebar_ended());
  expect(text).not.toContain(m.connect_sidebar_not_connected());
});

test.each([
  { name: "never connected", peers: undefined, marker: m.connect_sidebar_not_connected() },
  {
    name: "invited only",
    peers: [HOST_PEER, { ...HOST_PEER, id: "peer-invite", role: "peer", status: "invited" }],
    marker: m.connect_sidebar_not_connected(),
  },
  {
    name: "ended",
    peers: [
      HOST_PEER,
      { ...HOST_PEER, id: "peer-gone", role: "peer", status: "disconnected", joinedAt: 1 },
    ],
    marker: m.connect_sidebar_ended(),
  },
])("marks a $name external circle quietly", async ({ peers, marker }) => {
  const text = await renderExternalRow(peers);

  expect(text).toContain(TEAM.name);
  expect(text).toContain(marker);
});

test("fades overflowing names without adding space before the lock", async () => {
  const updates: Array<() => void> = [];
  vi.stubGlobal(
    "ResizeObserver",
    class NameResizeObserver {
      constructor(update: () => void) {
        updates.push(update);
      }
      observe() {}
      disconnect() {}
    },
  );
  const { view } = await setup({ team: { ...TEAM, visibility: "private" } });
  const name = view.getByText("Product", { selector: "span" });
  expect(name.classList.contains("sidebar-name-title")).toBe(false);
  Object.defineProperties(name, {
    scrollWidth: { configurable: true, value: 240 },
    clientWidth: { configurable: true, value: 100 },
  });
  updates.forEach((update) => {
    update();
  });
  expect(name.classList.contains("sidebar-name-title")).toBe(true);
  Object.defineProperty(name, "clientWidth", { configurable: true, value: 240 });
  updates.forEach((update) => {
    update();
  });
  expect(name.classList.contains("sidebar-name-title")).toBe(false);
});
