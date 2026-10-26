import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CurrentConnections from "$lib/components/ui/settings/parts/agents/CurrentConnections.test.svelte";
import { resetConnectedProviders } from "$lib/components/ui/settings/parts/agents/connectedProviders.test-state.svelte";

const pool = vi.hoisted(() => ({
  shares: { current: [] as unknown[], loading: false, error: undefined, refetch: () => {} },
  workspace: { current: { name: "Acme" }, loading: false, error: undefined, refetch: () => {} },
}));

vi.mock("@reintersect/zero", () => ({
  queries: {
    ai: { modelProviders: vi.fn(() => "ai.modelProviders") },
    modelPool: { shares: vi.fn(() => "modelPool.shares") },
    orgs: { current: vi.fn(() => "orgs.current") },
  },
  mutators: {
    ai: { disconnectProvider: vi.fn() },
    modelPool: { share: vi.fn(), setReserve: vi.fn(), unshare: vi.fn() },
  },
}));

vi.mock("@reintersect/zero-svelte", () => ({
  useZero: () => ({
    mutate: vi.fn(() => ({ client: Promise.resolve(), server: Promise.resolve() })),
  }),
}));

vi.mock("$lib/components/zero", async () => {
  const { connectedProviders } = await import(
    "$lib/components/ui/settings/parts/agents/connectedProviders.test-state.svelte"
  );

  return {
    useZeroQuery: (query: () => unknown) => {
      const name = query();

      if (name === "modelPool.shares") return pool.shares;
      if (name === "orgs.current") return pool.workspace;

      return connectedProviders;
    },
    useZeroMutation: () => ({ isPending: false, isPendingFor: () => false, mutate: vi.fn() }),
  };
});

vi.mock("$lib/hooks", () => ({ useFeatureFlag: () => ({ flagValue: true }) }));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: "user_1" }),
}));

vi.mock("$lib/effect", () => ({
  eq: {
    mutationOptions: (options: unknown) => options,
    queryOptions: (options: unknown) => options,
  },
  ModelRPCClient: {},
}));

const mocks = vi.hoisted(() => ({ mutate: vi.fn() }));

vi.mock("@tanstack/svelte-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/svelte-query")>();

  return {
    ...actual,
    createMutation: (options: () => { mutationKey?: readonly unknown[] }) => {
      const { mutationKey } = options();
      const status = { idle: true };

      return {
        isPending: false,
        get isIdle() {
          return status.idle;
        },
        mutate: (...args: unknown[]) => {
          status.idle = false;
          mocks.mutate(mutationKey, ...args);
        },
      };
    },
    createQuery: () => ({ data: undefined, error: null }),
    useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  };
});

const USAGE_REFRESH_KEY = ["model-provider", "refresh-account-usage"];

const usageRefreshes = () =>
  mocks.mutate.mock.calls.filter(
    ([key]) => JSON.stringify(key) === JSON.stringify(USAGE_REFRESH_KEY),
  );

const HOUR = 60 * 60 * 1000;

const CONNECTED = [
  {
    id: "auth_claude_1",
    provider: "AnthropicClaudeCode",
    accountEmail: "bruno@reintersect.com",
    createdAt: Date.now(),
    refreshFailedAt: null,
  },
];

const withUsage = (overrides: Record<string, unknown> = {}) => ({
  ...CONNECTED[0],
  planType: "max_20x",
  sessionUsedPercent: 51,
  sessionResetsAt: Date.now() + 2 * HOUR,
  weeklyUsedPercent: 14,
  weeklyResetsAt: Date.now() + 96 * HOUR,
  usingExtraUsage: false,
  usageObservedAt: Date.now(),
  limitedUntil: null,
  ...overrides,
});

const follows = (first: Node, second: Node) =>
  first.compareDocumentPosition(second) === Node.DOCUMENT_POSITION_FOLLOWING;

const disclosure = (provider = "Claude Code") =>
  screen.getByRole("button", { name: new RegExp(`^${provider}\\s*\\d+ accounts$`) });

const expand = (provider = "Claude Code") => fireEvent.click(disclosure(provider));

beforeEach(() => {
  cleanup();
  mocks.mutate.mockReset();
  resetConnectedProviders();
  pool.shares.current = [];
});

describe("CurrentConnections", () => {
  it("shows skeleton rows while loading, not an empty list", () => {
    resetConnectedProviders({ loading: true });

    render(CurrentConnections);

    expect(screen.getByTestId("provider-group-skeleton")).toBeTruthy();
    expect(screen.queryByText("Add provider")).toBeNull();
  });

  it("shows a retryable error instead of failing silently", async () => {
    const refetch = vi.fn();
    resetConnectedProviders({ error: new Error("offline"), refetch });

    render(CurrentConnections);

    expect(screen.getByTestId("providers-error")).toBeTruthy();
    expect(
      screen.getByRole("heading", { level: 3, name: "Couldn't load your providers" }),
    ).toBeTruthy();

    await fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("prefers the error over the rows it might still hold", () => {
    resetConnectedProviders({ current: CONNECTED, error: new Error("offline") });

    render(CurrentConnections);

    expect(screen.getByTestId("providers-error")).toBeTruthy();
    expect(screen.queryByText("Claude Code")).toBeNull();
  });

  it("keeps showing rows while refreshing, and says so once the hint is due", async () => {
    vi.useFakeTimers();
    resetConnectedProviders({ current: CONNECTED, incompleteWithData: true });

    render(CurrentConnections);

    expect(screen.queryByTestId("providers-refreshing")).toBeNull();

    await vi.advanceTimersByTimeAsync(600);
    expect(screen.getByTestId("providers-refreshing")).toBeTruthy();
    expect(screen.getByText("bruno@reintersect.com")).toBeTruthy();

    vi.useRealTimers();
  });

  it("keeps the hint up for as long as the sync is unconfirmed", async () => {
    vi.useFakeTimers();
    resetConnectedProviders({ current: CONNECTED, incompleteWithData: true });

    render(CurrentConnections);

    await vi.advanceTimersByTimeAsync(600);
    expect(screen.getByTestId("providers-refreshing")).toBeTruthy();

    await vi.advanceTimersByTimeAsync(60_000);
    expect(screen.getByTestId("providers-refreshing")).toBeTruthy();
    expect(screen.getByText("bruno@reintersect.com")).toBeTruthy();

    vi.useRealTimers();
  });

  it("clears the hint the moment the sync confirms", async () => {
    vi.useFakeTimers();
    resetConnectedProviders({ current: CONNECTED, incompleteWithData: true });

    render(CurrentConnections);

    await vi.advanceTimersByTimeAsync(600);
    expect(screen.getByTestId("providers-refreshing")).toBeTruthy();

    resetConnectedProviders({ current: CONNECTED, incompleteWithData: false });
    await vi.advanceTimersByTimeAsync(0);

    expect(screen.queryByTestId("providers-refreshing")).toBeNull();

    vi.useRealTimers();
  });

  it("titles the list with a Providers heading instead of a navigation landmark", () => {
    resetConnectedProviders({ current: CONNECTED });

    render(CurrentConnections);

    expect(screen.getByRole("heading", { level: 2, name: "Providers" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Providers" })).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("renders the account under its provider", () => {
    resetConnectedProviders({ current: CONNECTED });

    render(CurrentConnections);

    const accounts = screen.getByRole("list", { name: "Claude Code" });

    expect(within(accounts).getByText("bruno@reintersect.com")).toBeTruthy();
  });

  it("falls back to the provider name when the account has no email", () => {
    resetConnectedProviders({ current: [{ ...CONNECTED[0], accountEmail: null }] });

    render(CurrentConnections);

    expect(screen.getByRole("button", { name: "Actions for Claude Code" })).toBeTruthy();
    expect(
      within(screen.getByTestId("account-row")).getAllByText("Claude Code", { selector: "span" }),
    ).toHaveLength(2);
  });

  it("flags a provider whose refresh was rejected", () => {
    resetConnectedProviders({
      current: [{ ...CONNECTED[0], refreshFailedAt: Date.now() }],
    });

    render(CurrentConnections);

    expect(screen.getByText("Needs reconnection")).toBeTruthy();
  });

  it("does not flag a healthy provider", () => {
    resetConnectedProviders({ current: CONNECTED });

    render(CurrentConnections);

    expect(screen.queryByText("Needs reconnection")).toBeNull();
  });

  it("puts the fix on the flagged row rather than only behind the menu", () => {
    resetConnectedProviders({
      current: [{ ...CONNECTED[0], refreshFailedAt: Date.now() }],
    });

    render(CurrentConnections);

    expect(screen.getByRole("button", { name: "Reconnect bruno@reintersect.com" })).toBeTruthy();
  });

  it("marks an account its owner shared with the workspace", () => {
    resetConnectedProviders({ current: CONNECTED });
    pool.shares.current = [{ authId: "auth_claude_1", reservePercent: 50 }];

    render(CurrentConnections);

    expect(screen.getByTestId("account-shared").textContent).toBe("Shared");
  });

  it("leaves an account that isn't shared unmarked", () => {
    resetConnectedProviders({ current: CONNECTED });

    render(CurrentConnections);

    expect(screen.queryByTestId("account-shared")).toBeNull();
  });

  it("does not offer Reconnect on a healthy row", () => {
    resetConnectedProviders({ current: CONNECTED });

    render(CurrentConnections);

    expect(screen.queryByRole("button", { name: /Reconnect/ })).toBeNull();
  });

  it("groups every account of a provider under one header with a count", async () => {
    resetConnectedProviders({
      current: [
        { ...CONNECTED[0], id: "codex_1", provider: "OpenAICodex", accountEmail: "ops@acme.dev" },
        ...CONNECTED,
        { ...CONNECTED[0], id: "auth_claude_2", accountEmail: "maya@reintersect.com" },
      ],
    });

    render(CurrentConnections);
    await expand();

    const [claudeGroup, codexGroup] = screen.getAllByTestId("provider-group");
    const claude = screen.getByRole("list", { name: "Claude Code" });
    const codex = screen.getByRole("list", { name: "OpenAI Codex" });

    expect(claudeGroup?.contains(claude)).toBe(true);
    expect(codexGroup?.contains(codex)).toBe(true);
    expect(within(claude).getAllByTestId("account-row")).toHaveLength(2);
    expect(claudeGroup?.contains(screen.getByText("2 accounts"))).toBe(true);
    expect(screen.queryAllByText(/^\d+ accounts?$/)).toHaveLength(1);
    expect(within(codex).getByText("ops@acme.dev")).toBeTruthy();
  });

  it("says under each email whether the account is personal or which workspace it belongs to", async () => {
    resetConnectedProviders({
      current: [
        { ...CONNECTED[0], id: "claude_a_personal", accountKind: "Personal" },
        {
          ...CONNECTED[0],
          id: "claude_b_work",
          accountKind: "Organization",
          organizationName: "Acme Inc",
        },
        { ...CONNECTED[0], id: "claude_c_unnamed", accountKind: "Organization" },
      ],
    });

    render(CurrentConnections);

    await expand();

    const labels = screen
      .getAllByTestId("account-row")
      .map((row) => within(row).queryByText(/^(Personal|Acme Inc|Work account)$/)?.textContent);

    expect(labels).toStrictEqual(["Personal", "Acme Inc", "Work account"]);
  });

  it("adds no personal or work line until the account kind is known", () => {
    resetConnectedProviders({ current: [{ ...CONNECTED[0], organizationName: "Acme Inc" }] });

    render(CurrentConnections);

    expect(screen.queryByText("Personal")).toBeNull();
    expect(screen.queryByText("Work account")).toBeNull();
    expect(screen.queryByText("Acme Inc")).toBeNull();
  });

  it("names the personal and work account of one email apart for screen readers", async () => {
    resetConnectedProviders({
      current: [
        { ...CONNECTED[0], id: "claude_personal", accountKind: "Personal" },
        {
          ...CONNECTED[0],
          id: "claude_work",
          accountKind: "Organization",
          organizationName: "Acme Inc",
        },
      ],
    });

    render(CurrentConnections);
    await expand();

    expect(
      screen.getByRole("button", { name: "Actions for bruno@reintersect.com (Personal)" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Actions for bruno@reintersect.com (Acme Inc)" }),
    ).toBeTruthy();
  });

  it("shows the provider's own plan name when it has one", () => {
    resetConnectedProviders({ current: [withUsage({ planType: "team", planName: "Business" })] });

    render(CurrentConnections);

    expect(screen.getByText("Business")).toBeTruthy();
    expect(screen.queryByText("Team")).toBeNull();
  });

  it("shows a meter for each window the account reports, with its plan", () => {
    resetConnectedProviders({ current: [withUsage()] });

    render(CurrentConnections);

    expect(screen.getByText("Max 20x")).toBeTruthy();
    expect(screen.getByText("5-hour")).toBeTruthy();
    expect(screen.getByText("51%")).toBeTruthy();
    expect(screen.getByText("Weekly")).toBeTruthy();
    expect(screen.getByText("14%")).toBeTruthy();
    expect(screen.getAllByRole("progressbar")).toHaveLength(2);
  });

  it("shows only the weekly meter for a plan without a 5-hour window", () => {
    resetConnectedProviders({
      current: [withUsage({ sessionUsedPercent: null, sessionResetsAt: null })],
    });

    render(CurrentConnections);

    expect(screen.queryByText("5-hour")).toBeNull();
    expect(screen.getAllByRole("progressbar")).toHaveLength(1);
  });

  it("says there is no usage yet instead of empty meters", () => {
    resetConnectedProviders({ current: CONNECTED });

    render(CurrentConnections);

    expect(screen.getByText("No usage yet")).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("says when a reading is more than an hour old", () => {
    resetConnectedProviders({ current: [withUsage({ usageObservedAt: Date.now() - 3 * HOUR })] });

    render(CurrentConnections);

    expect(screen.getByText("Updated 3 hours ago")).toBeTruthy();
  });

  it("flags a limited account and turns only the full window critical", () => {
    resetConnectedProviders({
      current: [withUsage({ sessionUsedPercent: 100, limitedUntil: Date.now() + HOUR })],
    });

    render(CurrentConnections);

    expect(screen.getByText(/^Limited until /)).toBeTruthy();
    expect(
      screen.getAllByTestId("usage-meter").map((meter) => meter.getAttribute("data-tone")),
    ).toStrictEqual(["critical", "normal"]);
  });

  it("flags an account that is spending extra usage", () => {
    resetConnectedProviders({ current: [withUsage({ usingExtraUsage: true })] });

    render(CurrentConnections);

    expect(screen.getByText("Using extra usage")).toBeTruthy();
  });

  it("shows only the most pressing status", () => {
    resetConnectedProviders({
      current: [
        withUsage({
          refreshFailedAt: Date.now(),
          limitedUntil: Date.now() + HOUR,
          usingExtraUsage: true,
        }),
      ],
    });

    render(CurrentConnections);

    expect(screen.getByText("Needs reconnection")).toBeTruthy();
    expect(screen.queryByText(/^Limited until /)).toBeNull();
    expect(screen.queryByText("Using extra usage")).toBeNull();
  });

  it("asks for fresh usage once when the page opens with accounts", async () => {
    resetConnectedProviders({ current: CONNECTED });

    render(CurrentConnections);
    await tick();

    expect(usageRefreshes()).toHaveLength(1);

    resetConnectedProviders({
      current: [...CONNECTED, { ...CONNECTED[0], id: "auth_claude_2" }],
    });
    await tick();

    expect(usageRefreshes()).toHaveLength(1);
  });

  it("does not ask for usage when nothing is connected", async () => {
    render(CurrentConnections);
    await tick();

    expect(usageRefreshes()).toHaveLength(0);
  });

  it("still offers the Add row when nothing is connected", () => {
    resetConnectedProviders();

    render(CurrentConnections);

    expect(screen.getByText("Add provider")).toBeTruthy();
  });
});

const claudeAccounts = (count: number, overrides: Record<string, unknown> = {}) =>
  Array.from({ length: count }, (_, index) =>
    withUsage({
      id: `claude_${String(index).padStart(2, "0")}`,
      accountEmail: `person${index}@reintersect.com`,
      createdAt: Date.now() - (count - index) * HOUR,
      sessionUsedPercent: 10 + index * 5,
      weeklyUsedPercent: 5 + index * 5,
      ...overrides,
    }),
  );

describe("CurrentConnections provider summary", () => {
  it("counts accounts by state, with the total on the disclosure", () => {
    resetConnectedProviders({
      current: [
        ...claudeAccounts(2),
        withUsage({ id: "claude_limited", limitedUntil: Date.now() + HOUR }),
        withUsage({ id: "claude_expired", refreshFailedAt: Date.now() }),
      ],
    });

    render(CurrentConnections);

    const counts = screen.getByTestId("provider-counts");

    expect(within(disclosure()).getByText("4 accounts")).toBeTruthy();
    expect(within(counts).getByText("2 ready")).toBeTruthy();
    expect(within(counts).getByText("1 limited")).toBeTruthy();
    expect(within(counts).getByText("1 needs reconnection")).toBeTruthy();
  });

  it("leaves out the states no account is in", () => {
    resetConnectedProviders({ current: claudeAccounts(3) });

    render(CurrentConnections);

    const counts = screen.getByTestId("provider-counts");

    expect(within(counts).getByText("3 ready")).toBeTruthy();
    expect(within(counts).queryByText(/limited|reconnection/)).toBeNull();
  });

  it("shows just the provider name and the account for a single account", () => {
    resetConnectedProviders({ current: [withUsage()] });

    render(CurrentConnections);

    expect(screen.queryByTestId("provider-counts")).toBeNull();
    expect(screen.queryByTestId("provider-average")).toBeNull();
    expect(screen.queryByTestId("next-account")).toBeNull();
    expect(screen.queryByRole("button", { name: /accounts$/ })).toBeNull();
    expect(screen.getAllByTestId("account-row")).toHaveLength(1);
  });

  it("puts a lone account's Reconnect and menu on the provider title line, above the email", () => {
    resetConnectedProviders({ current: [withUsage({ refreshFailedAt: Date.now() })] });

    render(CurrentConnections);

    const row = screen.getByTestId("account-row");
    const title = within(row).getByText("Claude Code", { selector: "span" });
    const reconnect = within(row).getByRole("button", { name: "Reconnect bruno@reintersect.com" });
    const menu = within(row).getByRole("button", { name: "Actions for bruno@reintersect.com" });
    const email = within(row).getByText("bruno@reintersect.com");

    expect(screen.getByRole("list", { name: "Claude Code" }).contains(row)).toBe(true);
    expect(follows(title, reconnect)).toBe(true);
    expect(follows(reconnect, menu)).toBe(true);
    expect(follows(menu, email)).toBe(true);
  });

  it("opens a lone account's menu from a right-click on the provider title", async () => {
    resetConnectedProviders({ current: [withUsage()] });

    render(CurrentConnections);

    await fireEvent.contextMenu(
      within(screen.getByTestId("account-row")).getByText("Claude Code", { selector: "span" }),
    );

    expect(await screen.findByRole("menuitem", { name: "Disconnect" })).toBeTruthy();
  });

  it("averages the ready accounts on one line and names the soonest reset", () => {
    resetConnectedProviders({
      current: [
        withUsage({ id: "claude_a", sessionUsedPercent: 20, weeklyUsedPercent: 10 }),
        withUsage({ id: "claude_b", sessionUsedPercent: 60, weeklyUsedPercent: 30 }),
        withUsage({ id: "claude_limited", limitedUntil: Date.now() + HOUR }),
      ],
    });

    render(CurrentConnections);

    const average = screen.getByTestId("provider-average");
    const meters = within(average).getByRole("list", { name: "Average of ready accounts" });

    expect(within(average).getByText("Average")).toBeTruthy();
    expect(within(meters).getByText("40%")).toBeTruthy();
    expect(within(meters).getByText("20%")).toBeTruthy();
    expect(within(average).getByText(/^Soonest reset /)).toBeTruthy();
  });

  it("draws no box around the average", () => {
    resetConnectedProviders({ current: claudeAccounts(3) });

    render(CurrentConnections);

    const [group] = screen.getAllByTestId("provider-group");
    const boxes = group?.querySelectorAll(
      "[class*='ring-1'], [class*='rounded-lg'], [class*='rounded-xl'], [class*='bg-muted/']",
    );

    expect(boxes).toHaveLength(0);
  });

  it("puts accounts that need attention first", async () => {
    resetConnectedProviders({
      current: [
        withUsage({ id: "claude_a", accountEmail: "healthy@reintersect.com" }),
        withUsage({
          id: "claude_b",
          accountEmail: "expired@reintersect.com",
          refreshFailedAt: Date.now(),
        }),
      ],
    });

    render(CurrentConnections);
    await expand();

    const [first] = screen.getAllByTestId("account-row");

    expect(within(first as HTMLElement).getByText("expired@reintersect.com")).toBeTruthy();
  });

  it("tags the account new chats start on", async () => {
    resetConnectedProviders({
      current: [
        withUsage({
          id: "claude_busy",
          accountEmail: "busy@reintersect.com",
          weeklyUsedPercent: 80,
        }),
        withUsage({
          id: "claude_idle",
          accountEmail: "idle@reintersect.com",
          weeklyUsedPercent: 5,
        }),
      ],
    });

    render(CurrentConnections);
    await expand();

    const next = screen.getByTestId("next-account");
    const [idleRow] = screen.getAllByTestId("account-row");

    expect(idleRow?.contains(next)).toBe(true);
    expect(within(idleRow as HTMLElement).getByText("idle@reintersect.com")).toBeTruthy();
    expect(next.getAttribute("title")).toBe("New chats start here");
    expect(screen.getAllByTestId("next-account")).toHaveLength(1);
  });
});

const progressBars = (element: Element) => element.querySelectorAll("[role='progressbar']");

const figureText = (figure: HTMLElement) =>
  Array.from(figure.children)
    .filter((part) => !(part.hasAttribute("aria-hidden") || part.classList.contains("sr-only")))
    .map((part) => part.textContent?.trim())
    .join(" ");

describe("CurrentConnections with several accounts", () => {
  it("starts collapsed, showing the average and no accounts", () => {
    resetConnectedProviders({ current: claudeAccounts(7) });

    render(CurrentConnections);

    const [group] = screen.getAllByTestId("provider-group");

    expect(disclosure().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTestId("account-row")).toBeNull();
    expect(screen.queryByRole("list", { name: "Claude Code" })).toBeNull();
    expect(screen.getAllByTestId("average-meter")).toHaveLength(2);
    expect(progressBars(group as HTMLElement)).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /^Show / })).toBeNull();
  });

  it("opens and closes the account list from the provider header", async () => {
    resetConnectedProviders({ current: claudeAccounts(7) });

    render(CurrentConnections);

    const trigger = disclosure();

    await fireEvent.click(trigger);

    const list = screen.getByRole("list", { name: "Claude Code" });
    const controlled = document.getElementById(trigger.getAttribute("aria-controls") ?? "");

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(controlled?.contains(list)).toBe(true);
    expect(within(list).getAllByTestId("account-row")).toHaveLength(7);

    await fireEvent.click(trigger);

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await waitFor(() => expect(screen.queryByTestId("account-row")).toBeNull());
  });

  it("opens from the keyboard", async () => {
    resetConnectedProviders({ current: claudeAccounts(3) });

    render(CurrentConnections);

    await fireEvent.keyDown(disclosure(), { key: "Enter" });

    expect(screen.getAllByTestId("account-row")).toHaveLength(3);
  });

  it("shows each row's usage as one line of text, keeping bars for the average", async () => {
    resetConnectedProviders({
      current: [
        ...claudeAccounts(2),
        withUsage({
          id: "claude_busy",
          accountEmail: "busy@reintersect.com",
          sessionUsedPercent: 22,
          weeklyUsedPercent: 88,
        }),
      ],
    });

    render(CurrentConnections);
    await expand();

    const rows = screen.getAllByTestId("account-row");
    const busy = rows.find((row) => within(row).queryByText("busy@reintersect.com"));
    const figures = within(busy as HTMLElement).getAllByTestId("account-usage-figure");

    expect(rows.every((row) => progressBars(row).length === 0)).toBe(true);
    expect(figures.map(figureText)).toStrictEqual(["5-hour 22%", "Weekly 88%"]);
    expect(figures.map((figure) => figure.getAttribute("data-tone"))).toStrictEqual([
      "normal",
      "warning",
    ]);
    expect(within(figures[1] as HTMLElement).getByText("88%").className).toContain("amber");
    expect(screen.getAllByTestId("average-meter")).toHaveLength(2);
  });

  it("keeps bars in the row when the provider has a single account", () => {
    resetConnectedProviders({ current: [withUsage()] });

    render(CurrentConnections);

    expect(progressBars(screen.getByTestId("account-row"))).toHaveLength(2);
    expect(screen.queryByTestId("account-usage")).toBeNull();
  });

  it("puts an account that needs attention first once expanded", async () => {
    resetConnectedProviders({
      current: [
        ...claudeAccounts(6),
        withUsage({
          id: "claude_zz_expired",
          accountEmail: "expired@reintersect.com",
          refreshFailedAt: Date.now(),
        }),
      ],
    });

    render(CurrentConnections);
    await expand();

    const [first] = screen.getAllByTestId("account-row");

    expect(within(first as HTMLElement).getByText("expired@reintersect.com")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reconnect expired@reintersect.com" })).toBeTruthy();
  });

  it("gives a row one focus stop for its usage, with each reset for screen readers", async () => {
    resetConnectedProviders({ current: claudeAccounts(6) });

    render(CurrentConnections);
    await expand();

    const [first] = screen.getAllByTestId("account-row");
    const usage = within(first as HTMLElement).getByRole("group", {
      name: "Usage for person0@reintersect.com",
    });
    const [session] = within(usage).getAllByTestId("account-usage-figure");

    expect(usage.getAttribute("tabindex")).toBe("0");
    expect(session?.querySelector(".sr-only")?.textContent).toMatch(/^resets /);
  });

  it("says in the row when a reading is more than an hour old", async () => {
    resetConnectedProviders({
      current: [
        ...claudeAccounts(2),
        withUsage({ id: "claude_stale", usageObservedAt: Date.now() - 3 * HOUR }),
      ],
    });

    render(CurrentConnections);
    await expand();

    expect(screen.getByText("Updated 3 hours ago")).toBeTruthy();
  });

  it("offers a filter only above ten accounts, once expanded", async () => {
    resetConnectedProviders({ current: claudeAccounts(8) });

    render(CurrentConnections);
    await expand();

    expect(screen.queryByRole("searchbox")).toBeNull();

    cleanup();
    resetConnectedProviders({ current: claudeAccounts(11) });
    render(CurrentConnections);

    expect(screen.queryByRole("searchbox")).toBeNull();

    await expand();

    expect(screen.getByRole("searchbox", { name: "Filter Claude Code accounts" })).toBeTruthy();
  });

  it("filters by email, organization and plan, and says when nothing matches", async () => {
    resetConnectedProviders({
      current: [
        ...claudeAccounts(10),
        withUsage({
          id: "claude_work",
          accountEmail: "maya@acme.dev",
          accountKind: "Organization",
          organizationName: "Acme Inc",
          planType: "team",
          planName: "Team",
        }),
      ],
    });

    render(CurrentConnections);
    await expand();

    const filter = screen.getByRole("searchbox", { name: "Filter Claude Code accounts" });

    await fireEvent.input(filter, { target: { value: "ACME" } });

    expect(screen.getAllByTestId("account-row")).toHaveLength(1);
    expect(screen.getByText("maya@acme.dev")).toBeTruthy();

    await fireEvent.input(filter, { target: { value: "team" } });

    expect(screen.getAllByTestId("account-row")).toHaveLength(1);

    await fireEvent.input(filter, { target: { value: "nobody" } });

    expect(screen.queryByTestId("account-row")).toBeNull();
    expect(screen.getByRole("status").textContent?.trim()).toBe("No accounts match");
  });
});

const fable = (overrides: Record<string, unknown> = {}) => ({
  family: "fable",
  label: "Fable",
  usedPercent: 40,
  resetsAt: Date.now() + 72 * HOUR,
  limitedUntil: null,
  ...overrides,
});

describe("CurrentConnections model limits", () => {
  it("adds a Fable weekly bar to a single account that reports one", () => {
    resetConnectedProviders({
      current: [withUsage({ scopedLimits: [fable({ usedPercent: 64 })] })],
    });

    render(CurrentConnections);

    expect(screen.getByText("Fable weekly")).toBeTruthy();
    expect(screen.getByText("64%")).toBeTruthy();
    expect(screen.getAllByRole("progressbar")).toHaveLength(3);
  });

  it("flags a model limit on the row but still counts the account ready", async () => {
    resetConnectedProviders({
      current: [
        withUsage({
          id: "claude_fable_limited",
          accountEmail: "limited@reintersect.com",
          weeklyUsedPercent: 88,
          scopedLimits: [fable({ usedPercent: 100, limitedUntil: Date.now() + 48 * HOUR })],
        }),
        withUsage({
          id: "claude_fable_free",
          accountEmail: "free@reintersect.com",
          weeklyUsedPercent: 10,
          scopedLimits: [fable({ usedPercent: 28 })],
        }),
      ],
    });

    render(CurrentConnections);

    const counts = screen.getByTestId("provider-counts");

    expect(within(counts).getByText("2 ready")).toBeTruthy();
    expect(within(counts).queryByText(/limited/)).toBeNull();
    expect(within(screen.getByTestId("provider-average")).getByText("Fable weekly")).toBeTruthy();

    await expand();

    const [limitedRow, freeRow] = screen.getAllByTestId("account-row");

    expect(within(limitedRow as HTMLElement).getByText(/^Fable limited until /)).toBeTruthy();
    expect(freeRow?.contains(screen.getByTestId("next-account"))).toBe(true);
  });

  it("names each window in the row and shows only the windows an account has", async () => {
    resetConnectedProviders({
      current: [
        ...claudeAccounts(5),
        withUsage({
          id: "claude_fable",
          accountEmail: "fable@reintersect.com",
          sessionUsedPercent: 1,
          weeklyUsedPercent: 1,
          scopedLimits: [fable({ usedPercent: 64 })],
        }),
      ],
    });

    render(CurrentConnections);
    await expand();

    const [fableRow, plainRow] = screen.getAllByTestId("account-row");
    const fableFigures = within(fableRow as HTMLElement).getAllByTestId("account-usage-figure");
    const plainFigures = within(plainRow as HTMLElement).getAllByTestId("account-usage-figure");

    expect(fableFigures.map(figureText)).toStrictEqual([
      "5-hour 1%",
      "Weekly 1%",
      "Fable weekly 64%",
    ]);
    expect(plainFigures).toHaveLength(2);
    expect(within(plainRow as HTMLElement).queryByText("Fable weekly")).toBeNull();
  });

  it("leaves out a window an account does not report instead of an empty slot", async () => {
    resetConnectedProviders({
      current: [
        ...claudeAccounts(5),
        withUsage({
          id: "claude_weekly_only",
          accountEmail: "weekly@reintersect.com",
          sessionUsedPercent: null,
          sessionResetsAt: null,
          weeklyUsedPercent: 1,
        }),
      ],
    });

    render(CurrentConnections);
    await expand();

    const [weeklyOnly] = screen.getAllByTestId("account-row");
    const figures = within(weeklyOnly as HTMLElement).getAllByTestId("account-usage-figure");

    expect(figures.map(figureText)).toStrictEqual(["Weekly 1%"]);
  });
});
