import { cleanup, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NotificationsList from "./NotificationsList.svelte";

interface NotificationInput {
  readonly id: string;
  readonly subject: string;
  readonly relevance: number;
  readonly createdAt: number;
}

const capture = vi.hoisted(() => vi.fn());
const startupReadyChecks = vi.hoisted(() => [] as Array<() => boolean>);
const permalinkState = vi.hoisted(() => ({ id: null as string | null }));
const virtualListPropsCapture = vi.hoisted(() => vi.fn());

vi.mock("@reintersect/zero", () => ({
  NOTIFICATIONS_PAGE_SIZE: 100,
  getNotificationsPageQuery: vi.fn(),
  mutators: { notifications: { changeReadStatus: vi.fn(), changeArchivedStatus: vi.fn() } },
  queries: { notifications: { byId: vi.fn(), touchingMyWork: vi.fn() } },
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));

vi.mock("$lib/components/zero", async () => {
  const { SvelteMap } = await import("svelte/reactivity");
  const leadingStore = new SvelteMap<string, unknown>();
  const listStore = new SvelteMap<string, unknown>();

  type Thunk = () => unknown;
  type VirtualListProps = {
    children: (anchor: unknown, ...args: Thunk[]) => void;
    controller?: unknown;
    empty?: (anchor: unknown) => void;
    permalinkID?: string | null;
  };

  const controller = {
    get error() {
      return listStore.get("controllerError");
    },
    get navigationFailed() {
      return listStore.get("navigationFailed") === true;
    },
    get openingPending() {
      return listStore.get("openingPending") === true;
    },
    get navigationPending() {
      return listStore.get("navigationPending") === true;
    },
    get total() {
      return (
        (listStore.get("total") as number | undefined) ??
        ((listStore.get("rows") ?? []) as unknown[]).length
      );
    },
    get complete() {
      return listStore.get("complete") === true;
    },
  };

  return {
    leadingStore,
    listStore,
    ZeroVirtualList: (anchor: unknown, props: VirtualListProps) => {
      virtualListPropsCapture(props);
      props.controller = controller;

      const rows = (listStore.get("rows") ?? []) as unknown[];
      if (rows.length === 0) {
        props.empty?.(anchor);

        return;
      }

      for (const [index, row] of rows.entries()) {
        props.children(
          anchor,
          () => row,
          () => index,
          () => rows[index - 1],
          () => rows[index + 1],
        );
      }
    },
    useZero: () => ({ mutate: vi.fn() }),
    useZeroQuery: () => ({
      get current() {
        return leadingStore.get("rows");
      },
      get error() {
        return leadingStore.get("error");
      },
      get complete() {
        return leadingStore.get("complete") === true;
      },
      get stale() {
        return leadingStore.get("stale") === true;
      },
      loading: false,
      get incompleteWithData() {
        return leadingStore.get("incompleteWithData") === true;
      },
      refetch: vi.fn(),
    }),
  };
});

const { leadingStore, listStore } = (await import("$lib/components/zero")) as unknown as {
  leadingStore: Map<string, unknown>;
  listStore: Map<string, unknown>;
};

vi.mock("$lib/components/notifications/NotificationFilters.svelte", () => ({
  default: () => ({ getAnyFiltersApplied: () => false }),
}));

vi.mock("$lib/components/notifications/useNotificationClick", () => ({
  useNotificationClick: () => vi.fn(),
}));

vi.mock("$lib/components/notifications/useNotificationTargetPrefetch.svelte", () => ({
  useNotificationTargetPrefetch: vi.fn(),
}));

vi.mock("$lib/components/authGuard/context", () => ({
  AUTH_CTX_KEY: Symbol("auth"),
  useAuthContext: () => ({ memberId: "member-1", orgId: "organization-1", userId: "user-1" }),
}));

vi.mock("$lib/hooks", () => ({
  useRowInteractive: () => ({ ready: true }),
  usePermalinkHash: () => ({
    get id() {
      return permalinkState.id;
    },
  }),
}));

vi.mock("$lib/pushNotifications", () => ({
  closeBrowserNotificationsByIds: vi.fn(),
  usePushNotifications: () => ({
    capability: "unsupported",
    hasCheckedPermission: true,
    isDesktop: false,
    operation: "idle",
    permission: "default",
    enable: vi.fn(),
  }),
}));

vi.mock("$lib/stores/appShell.svelte", () => ({
  useAppShellContext: () => ({ mainContent: null }),
}));

vi.mock("$lib/stores/appStartup.svelte", () => ({
  useAppStartup: () => undefined,
  useAppStartupReady: (read: () => boolean) => startupReadyChecks.push(read),
}));

vi.mock("nuqs-svelte", () => ({
  parseAsBoolean: { withDefault: () => ({}) },
  useQueryState: () => ({ current: false }),
}));

vi.mock("runed", () => ({
  PersistedState: class PersistedStateStub {
    current = true;
  },
}));

vi.useFakeTimers({ now: new Date(2026, 8, 15, 12, 0, 0), toFake: ["Date"] });

const DAY = 86_400_000;
const CREATED_AT = Date.now();

const row = ({ id, subject, relevance, createdAt }: NotificationInput) => ({
  id,
  subject,
  relevance,
  createdAt,
  memberId: "member-1",
  body: `Body of ${id}`,
  notificationType: "new-circle-post",
  redirectUrl: null,
  avatar: null,
  data: {},
  isRead: false,
  isArchived: false,
  isSnoozed: false,
  snoozedUntil: null,
  deliveredAt: [],
  updatedAt: createdAt,
  readAt: null,
  firstSeenAt: null,
  archivedAt: null,
  primaryActionLabel: null,
  primaryActionUrl: null,
  secondaryActionLabel: null,
  secondaryActionUrl: null,
  tags: [],
  deleteKeys: [],
  readKeys: [],
  activeEpisodeGroupId: null,
});

const NEWEST = row({
  id: "notification-newest",
  subject: "Newest scored conversation",
  relevance: 0.4,
  createdAt: CREATED_AT,
});

const OLDEST = row({
  id: "notification-oldest",
  subject: "Oldest scored conversation",
  relevance: 0.91,
  createdAt: CREATED_AT - DAY,
});

const TODAY_ROW = row({
  id: "notification-today",
  subject: "Ordinary conversation today",
  relevance: 0,
  createdAt: CREATED_AT - 3_600_000,
});

const YESTERDAY_ROW = row({
  id: "notification-yesterday",
  subject: "Ordinary conversation yesterday",
  relevance: 0,
  createdAt: CREATED_AT - DAY - 3_600_000,
});

const LANDMARKS = new Set([
  "Today",
  "Yesterday",
  "Touches your work",
  NEWEST.subject,
  OLDEST.subject,
  TODAY_ROW.subject,
  YESTERDAY_ROW.subject,
]);

const flow = (container: HTMLElement) =>
  [...container.querySelectorAll("p, span")]
    .map((node) => node.textContent?.trim() ?? "")
    .filter((text) => LANDMARKS.has(text));

const startupIsReady = () => {
  const read = startupReadyChecks.at(-1);
  if (read === undefined) throw new Error("NotificationsList did not register startup readiness");

  return read();
};

beforeEach(() => {
  leadingStore.clear();
  listStore.clear();
  capture.mockClear();
  startupReadyChecks.length = 0;
  permalinkState.id = null;
  virtualListPropsCapture.mockClear();
});

afterEach(cleanup);

describe("NotificationsList leading run", () => {
  it("renders the notifications that touch the reader's work", () => {
    leadingStore.set("rows", [NEWEST, OLDEST]);

    render(NotificationsList);

    expect(screen.getAllByText("Touches your work")).toHaveLength(2);
    expect(screen.getByText("Newest scored conversation")).not.toBeNull();
    expect(screen.getByText("Oldest scored conversation")).not.toBeNull();
  });

  it("keeps the query order so each leading row keeps its own date", () => {
    leadingStore.set("rows", [NEWEST, OLDEST]);

    render(NotificationsList);

    const subjects = screen
      .getAllByText(/scored conversation$/)
      .map((element) => element.textContent);

    expect(subjects).toStrictEqual(["Newest scored conversation", "Oldest scored conversation"]);
  });

  it("renders nothing while the first read is still settling", () => {
    render(NotificationsList);

    expect(screen.queryByText("Touches your work")).toBeNull();
    expect(capture).not.toHaveBeenCalled();
  });

  it("renders nothing when the leading query fails", () => {
    leadingStore.set("rows", [NEWEST]);
    leadingStore.set("error", new Error("sync dropped"));

    render(NotificationsList);

    expect(screen.queryByText("Touches your work")).toBeNull();
    expect(capture).not.toHaveBeenCalled();
  });
});

describe("NotificationsList startup readiness", () => {
  it("keeps loaded main rows covered until the leading query confirms their layout", () => {
    listStore.set("rows", [TODAY_ROW]);
    leadingStore.set("stale", true);

    render(NotificationsList);

    expect(startupIsReady()).toBe(false);

    leadingStore.set("stale", false);
    leadingStore.set("complete", true);

    expect(startupIsReady()).toBe(true);
  });

  it("keeps an empty main list pending when its query is incomplete, even if the leading query errors", () => {
    listStore.set("total", 0);
    listStore.set("complete", false);
    leadingStore.set("error", new Error("sync dropped"));

    render(NotificationsList);

    expect(startupIsReady()).toBe(false);
  });

  it("releases a confirmed empty state after both queries complete", () => {
    listStore.set("total", 0);
    listStore.set("complete", true);
    leadingStore.set("rows", []);
    leadingStore.set("complete", true);

    render(NotificationsList);

    expect(startupIsReady()).toBe(true);
  });

  it("keeps a pending permalink navigation behind the startup gate", () => {
    permalinkState.id = "notification-target";
    listStore.set("rows", [TODAY_ROW]);
    listStore.set("navigationPending", true);

    render(NotificationsList);

    expect(virtualListPropsCapture).toHaveBeenCalledWith(
      expect.objectContaining({ permalinkID: "notification-target" }),
    );
    expect(startupIsReady()).toBe(false);
  });
});

describe("NotificationsList day groups", () => {
  it("heads today once and puts the leading row above the ordinary rows", () => {
    leadingStore.set("rows", [NEWEST]);
    listStore.set("rows", [TODAY_ROW]);

    const { container } = render(NotificationsList);

    expect(screen.getAllByText("Today")).toHaveLength(1);
    expect(flow(container)).toStrictEqual([
      "Today",
      "Touches your work",
      NEWEST.subject,
      TODAY_ROW.subject,
    ]);
  });

  it("puts a leading row from an older day at the top of that day", () => {
    leadingStore.set("rows", [NEWEST, OLDEST]);
    listStore.set("rows", [TODAY_ROW, YESTERDAY_ROW]);

    const { container } = render(NotificationsList);

    expect(screen.getAllByText("Today")).toHaveLength(1);
    expect(screen.getAllByText("Yesterday")).toHaveLength(1);
    expect(flow(container)).toStrictEqual([
      "Today",
      "Touches your work",
      NEWEST.subject,
      TODAY_ROW.subject,
      "Yesterday",
      "Touches your work",
      OLDEST.subject,
      YESTERDAY_ROW.subject,
    ]);
  });

  it("heads a leading day the list has no ordinary row for", () => {
    leadingStore.set("rows", [NEWEST]);
    listStore.set("rows", [YESTERDAY_ROW]);

    const { container } = render(NotificationsList);

    expect(flow(container)).toStrictEqual([
      "Today",
      "Touches your work",
      NEWEST.subject,
      "Yesterday",
      YESTERDAY_ROW.subject,
    ]);
  });

  it("keeps a leading day older than every ordinary row at the end of the list", () => {
    leadingStore.set("rows", [OLDEST]);
    listStore.set("rows", [TODAY_ROW]);

    const { container } = render(NotificationsList);

    expect(flow(container)).toStrictEqual([
      "Today",
      TODAY_ROW.subject,
      "Yesterday",
      "Touches your work",
      OLDEST.subject,
    ]);
  });

  it("groups the run by day while the list is empty", () => {
    leadingStore.set("rows", [NEWEST, OLDEST]);

    const { container } = render(NotificationsList);

    expect(flow(container)).toStrictEqual([
      "Today",
      "Touches your work",
      NEWEST.subject,
      "Yesterday",
      "Touches your work",
      OLDEST.subject,
    ]);
  });
});

describe("NotificationsList touches-your-work analytics", () => {
  it("captures one shown event per leading notification", () => {
    leadingStore.set("rows", [NEWEST, OLDEST]);

    render(NotificationsList);

    expect(capture).toHaveBeenCalledTimes(2);
    expect(capture).toHaveBeenCalledWith("notification_touches_work_shown", {
      notification_id: "notification-newest",
      notification_type: "new-circle-post",
    });
    expect(capture).toHaveBeenCalledWith("notification_touches_work_shown", {
      notification_id: "notification-oldest",
      notification_type: "new-circle-post",
    });
  });

  it("captures nothing twice for a notification already shown in this list load", async () => {
    leadingStore.set("rows", [NEWEST]);

    render(NotificationsList);
    leadingStore.set("rows", [NEWEST, OLDEST]);
    await tick();

    expect(capture).toHaveBeenCalledTimes(2);
    expect(capture.mock.calls.map((call) => call[1].notification_id)).toStrictEqual([
      "notification-newest",
      "notification-oldest",
    ]);
  });
});
