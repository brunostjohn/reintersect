import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import type { ComponentProps } from "svelte";
import type TeamsCollapsible from "./TeamsCollapsible.svelte";
import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { SvelteURL } from "svelte/reactivity";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import { readStateFixture, teamHeadFixture } from "$lib/story/turnStateFixtures";
import TeamsCollapsibleHarness from "./TeamsCollapsibleHarness.test.svelte";

type RowProps = ComponentProps<typeof TeamsCollapsible>;

const flag = vi.hoisted(() => ({ value: true as boolean | undefined }));
const route = new SvelteURL("http://localhost/circles/product/board");
const apps = vi.hoisted(() => ({ streams: 0, unseen: 0 }));

vi.mock("$app/navigation", () => ({ goto: vi.fn(), preloadCode: vi.fn() }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({
  navigating: { to: null },
  page: {
    get url() {
      return route;
    },
    state: {},
  },
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$lib/hooks/useCircleChatFlag.svelte", () => ({
  useCircleChatFlag: () => ({
    get flagValue() {
      return flag.value;
    },
  }),
}));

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
  kind: "chat",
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

const preloads: string[] = [];

const STREAM_IDS = ["stream-deploys", "stream-github"];

const zeroRows = (queryName: string | undefined, needsMe: number) => {
  if (queryName === "circleChat.conversations") {
    return Array.from({ length: needsMe }, (_, index) => ({ id: `card-${index}` }));
  }
  if (queryName === "circles.meMember") {
    return {
      id: "team-member-me",
      teamId: TEAM.id,
      role: "member",
      createdAt: 1,
      joinedAt: 1,
      ...readStateFixture({ id: "team-member-me" }),
    };
  }
  if (queryName === "appStreams.forCircle") {
    return STREAM_IDS.slice(0, apps.streams).map((id) => ({
      id,
      teamId: TEAM.id,
      name: id,
      createdAt: 1,
      revokedAt: null,
      subscriptions: undefined,
    }));
  }
  if (queryName === "appStreams.unseenConversations") {
    return Array.from({ length: apps.unseen }, (_, index) => ({ id: `app-post-${index}` }));
  }
  if (queryName === "circles.unseenActivityByPost") {
    return [
      {
        id: "feed-derived",
        teamId: TEAM.id,
        postId: "post-derived",
        sortPath: "00000000",
        activitySortPath: "activity-derived",
        subscribers: undefined,
        activity: {
          id: "activity-derived",
          createdAt: 1,
          teamId: TEAM.id,
          postId: "post-derived",
          replyId: null,
          actorId: "member-other",
        },
      },
    ];
  }

  return undefined;
};

const streamedTo = <T extends { readonly id: string }>(team: T, latestStreamEntryId: string) => ({
  ...team,
  ...teamHeadFixture({
    id: team.id,
    latestStreamEntryId,
    postCount: 1,
    eventCount: 1,
    createdAt: 1,
  }),
});

const DERIVED_CONVERSATION = {
  ...TEAM,
  messageBoardActivity: {
    id: "activity-derived",
    teamId: TEAM.id,
    postId: "post-derived",
    replyId: null,
    actorId: "member-other",
    createdAt: 1,
  },
};

const ambientMarks = (container: HTMLElement) => {
  const chat = subNavLinks(container).find((link) => link.dataset.circleView === "chat");

  return {
    row: container.querySelector("li[data-sidebar-activity]")?.getAttribute("data-sidebar-ambient"),
    chatDot: Boolean(chat?.querySelector(".bg-brand-500")),
  };
};

beforeEach(() => {
  flag.value = true;
  route.pathname = "/circles/product/board";
  apps.streams = 0;
  apps.unseen = 0;
  preloads.length = 0;
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class IntersectionObserverStub {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const setup = async (overrides: Partial<RowProps> = {}, needsMe = 0) => {
  const sidebar = { open: true, openMobile: false, isMobile: false, setOpenMobile: vi.fn() };
  const context = new Map<unknown, unknown>([
    [AUTH_CTX_KEY, SESSION],
    [Symbol.for("scn-sidebar"), sidebar],
    [
      ZERO_CONTEXT_KEY,
      {
        clientID: "test",
        context: SESSION,
        current: {
          preload: vi.fn((query: { query: { queryName: string } }) => {
            preloads.push(query.query.queryName);

            return { cleanup: vi.fn(), complete: Promise.resolve() };
          }),
        },
        destroyView: vi.fn(),
        materialize: (
          _query: unknown,
          _refetch: unknown,
          _options: unknown,
          _args: unknown,
          queryName: string | undefined,
        ) => ({
          current: zeroRows(queryName, needsMe),
          details: { type: "complete" },
          destroy: vi.fn(),
          updateTTL: vi.fn(),
        }),
      },
    ],
  ]);
  const view = render(TeamsCollapsibleHarness, {
    props: { rowProps: { ...ROW_PROPS, ...overrides } },
    context,
  });
  await tick();

  return view;
};

const subNavLinks = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLAnchorElement>("a[data-circle-view]"));

test("keeps the active circle open without a chevron or intercepting navigation", async () => {
  const view = await setup();
  const link = view.getByTestId("circleButton");

  expect(link.querySelector("[data-circle-nav-chevron]")).toBeNull();
  expect(link.getAttribute("aria-expanded")).toBe("true");
  expect(await fireEvent.click(link)).toBe(true);
  expect(link.getAttribute("aria-expanded")).toBe("true");
});

test("modified circle clicks preserve navigation without changing expansion", async () => {
  const view = await setup();

  expect(await fireEvent.click(view.getByTestId("circleButton"), { metaKey: true })).toBe(true);
  expect(view.getByTestId("circleButton").getAttribute("aria-expanded")).toBe("true");
});

test("opens the active chat circle on its views and marks the one on screen", async () => {
  const view = await setup();
  const links = subNavLinks(view.container);

  expect(links.map((link) => link.getAttribute("href"))).toEqual([
    "/circles/product",
    "/circles/product/conversations",
  ]);
  expect(
    links.find((link) => link.dataset.circleView === "conversations")?.getAttribute("aria-current"),
  ).toBe("page");
  expect(view.getByTestId("circleButton").getAttribute("data-active")).toBe("false");
});

test("warms only a linked sub-nav view, never the circle's chat entry", async () => {
  const view = await setup();
  const conversations = subNavLinks(view.container).find(
    (link) => link.dataset.circleView === "conversations",
  );

  if (!conversations) throw new Error("Expected a Conversations link");

  await fireEvent(conversations, new FocusEvent("focusin", { bubbles: true }));

  expect(preloads).toContain("circleChat.conversations");
  expect(preloads).not.toContain("circles.thisCircle");
  expect(preloads).not.toContain("circleChat.stream");

  await fireEvent(view.getByTestId("circleButton"), new FocusEvent("focusin", { bubbles: true }));

  expect(preloads).toContain("circles.thisCircle");
  expect(preloads).toContain("circleChat.stream");
});

test("adds App streams after Conversations when the circle has streams, with what's new", async () => {
  apps.streams = 2;
  apps.unseen = 3;

  const view = await setup();
  const links = subNavLinks(view.container);
  const appStreams = links.find((link) => link.dataset.circleView === "apps");

  if (!appStreams) throw new Error("Expected an App streams link");

  expect(links.map((link) => link.dataset.circleView)).toEqual(["chat", "conversations", "apps"]);
  expect(appStreams.getAttribute("href")).toBe("/circles/product/app-streams");
  expect(appStreams.getAttribute("aria-current")).toBeNull();
  expect(within(appStreams).getByText(m.circles_apps_nav_unseen({ count: "6" }))).toBeTruthy();
});

test("keeps App streams on screen while it is open, even with no streams", async () => {
  route.pathname = "/circles/product/app-streams";

  const view = await setup();
  const appStreams = subNavLinks(view.container).find((link) => link.dataset.circleView === "apps");

  expect(appStreams?.getAttribute("aria-current")).toBe("page");
  expect(appStreams?.textContent?.trim()).toBe(m.circles_apps_label());
});

test("moves the unread count onto Chat while the circle is open", async () => {
  const view = await setup({ notificationCount: 3 });
  const chat = subNavLinks(view.container).find((link) => link.dataset.circleView === "chat");

  expect(view.container.querySelector('[data-sidebar="menu-badge"]')).toBeNull();
  expect(chat?.textContent).toContain("3");
});

test("keeps a muted circle's crossed bell on its row while it is open", async () => {
  const view = await setup({ notificationCount: 3, notificationsMutedAt: 1 });
  const badge = view.container.querySelector<HTMLElement>('[data-sidebar="menu-badge"]');

  if (!badge) throw new Error("Expected the muted badge");

  expect(within(badge).getByLabelText(m.common_status_notifications_muted())).toBeTruthy();
  expect(view.container.querySelector("[data-chat-unread]")).toBeNull();
});

test("shows what is waiting on you beside Conversations", async () => {
  const view = await setup({}, 2);
  const conversations = subNavLinks(view.container).find(
    (link) => link.dataset.circleView === "conversations",
  );

  if (!conversations) throw new Error("Expected a Conversations link");

  expect(
    within(conversations).getByText(m.circle_chat_shell_waiting_on_you({ count: "2" })),
  ).toBeTruthy();
});

test("shows no dot in a chat circle the member has read, whatever Reintersect derived", async () => {
  const view = await setup({
    team: streamedTo(DERIVED_CONVERSATION, "entry-2"),
    chatReadEntryId: "entry-2",
  });

  expect(ambientMarks(view.container)).toStrictEqual({ row: "false", chatDot: false });
});

test("shows the dot on Chat and the circle row while a chat message is unread", async () => {
  const view = await setup({
    team: streamedTo(TEAM, "entry-3"),
    chatReadEntryId: "entry-2",
  });

  expect(ambientMarks(view.container)).toStrictEqual({ row: "true", chatDot: true });
});

test("leaves the dot off while the chat it stands for is on screen", async () => {
  route.pathname = "/circles/product";

  const view = await setup({
    team: streamedTo(TEAM, "entry-3"),
    chatReadEntryId: "entry-2",
  });

  expect(ambientMarks(view.container)).toStrictEqual({ row: "false", chatDot: false });
});

test("keeps the board's activity rule when the chat flag is off", async () => {
  flag.value = false;

  const view = await setup({
    team: streamedTo(DERIVED_CONVERSATION, "entry-2"),
    chatReadEntryId: "entry-2",
  });

  expect(
    view.container.querySelector("li[data-sidebar-activity]")?.getAttribute("data-sidebar-ambient"),
  ).toBe("true");
});

test("never registers sub-items for sidebar activity tracking", async () => {
  const view = await setup({ notificationCount: 3 });

  expect(view.container.querySelectorAll("[data-sidebar-activity]")).toHaveLength(1);
});

test("opens only on its route and closes when navigating away", async () => {
  const view = await setup();
  const link = view.getByTestId("circleButton");

  expect(link.getAttribute("aria-expanded")).toBe("true");
  route.pathname = "/circles/design";
  await tick();
  expect(link.getAttribute("aria-expanded")).toBe("false");
  route.pathname = "/circles/product/conversations";
  await tick();
  expect(link.getAttribute("aria-expanded")).toBe("true");
  route.pathname = "/people";
  await tick();
  expect(link.getAttribute("aria-expanded")).toBe("false");
});
const HOST_PEER = {
  id: "peer-host",
  kind: "reintersect",
  role: "host",
  status: "active",
  displayName: "Acme",
  avatarUrl: null,
  organizationId: SESSION.orgId,
  statusReason: null,
  disconnectedAt: null,
  updatedAt: 1,
} satisfies OwnConnectPeer;

const sharedWith = (other: Partial<OwnConnectPeer>): OwnConnectPeer => {
  const peer: OwnConnectPeer = { ...HOST_PEER, id: "peer-other", role: "peer", ...other };

  return { ...HOST_PEER, connection: { peers: [HOST_PEER, peer] } };
};

test.each([
  { name: "another Reintersect workspace", other: {}, shown: true },
  {
    name: "a Discord forum",
    other: { kind: "discord" as const, chatChannelKind: "forum" },
    shown: false,
  },
  {
    name: "a Slack channel",
    other: { kind: "slack" as const, chatChannelKind: "text" },
    shown: true,
  },
])("decides a host circle shared with $name from its peers", async ({ other, shown }) => {
  const view = await setup({
    team: { ...TEAM, external: true },
    connectPeer: sharedWith(other),
  });

  expect(view.getByTestId("circleButton").hasAttribute("aria-expanded")).toBe(shown);
});

test.each([
  {
    name: "a posts-only circle",
    overrides: { team: { ...TEAM, kind: "posts" as const } },
    on: true,
  },
  { name: "the flag being off", overrides: {}, on: false },
])("keeps the plain row for $name", async ({ overrides, on }) => {
  flag.value = on;

  const view = await setup(overrides);

  expect(view.getByTestId("circleButton").hasAttribute("aria-expanded")).toBe(false);
  expect(subNavLinks(view.container)).toHaveLength(0);
});
