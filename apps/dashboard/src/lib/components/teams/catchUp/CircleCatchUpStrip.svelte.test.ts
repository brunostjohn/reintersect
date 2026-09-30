import { deterministicUlid } from "@reintersect/database/ulid";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CircleCatchUpStrip from "./CircleCatchUpStrip.svelte";

interface MemoryRow {
  readonly id: string;
  readonly kind: string;
  readonly text: string;
  readonly createdAt: number;
  readonly salience: string;
  readonly validUntil: number | null;
  readonly provenance?: MemoryProvenance;
}

interface MemoryProvenance {
  readonly postId: string;
  readonly callSegmentSeq?: number | null;
  readonly callSegmentStartMs?: number | null;
  readonly call?: {
    readonly id: string;
    readonly postId: string;
    readonly title: string | null;
    readonly post?: { readonly aiGeneratedTitle: string | null };
  };
}

const capture = vi.hoisted(() => vi.fn());
const startupContext = vi.hoisted(() => ({
  current: undefined as { pending: boolean } | undefined,
}));

vi.mock("$lib/stores/appStartup.svelte", () => ({ useAppStartup: () => startupContext.current }));

const zeroContext = vi.hoisted(() => ({ userId: "user-1" }));

const query = vi.hoisted(() => ({
  current: [] as unknown,
  loading: false,
  incompleteWithData: false,
  error: undefined as unknown,
  refetch: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  queries: { memories: { circleCore: vi.fn(), sinceLastLook: vi.fn() } },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => query,
  useZero: () => ({ context: zeroContext }),
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));

const LAST_LOOK_ACTIVITY_ID = deterministicUlid(Date.UTC(2026, 6, 1), "last-look");

const row = (overrides: Partial<MemoryRow> & Pick<MemoryRow, "kind" | "text">): MemoryRow => ({
  id: `${overrides.kind}-row`,
  createdAt: Date.UTC(2026, 6, 1, 12),
  salience: "useful",
  validUntil: null,
  ...overrides,
});

const storage = new Map<string, string>();

const stripProps = {
  circleId: "team-1",
  circleSlug: "design-systems",
  lastLookActivityId: LAST_LOOK_ACTIVITY_ID,
};

beforeEach(() => {
  query.current = [];
  query.loading = false;
  query.incompleteWithData = false;
  query.error = undefined;
  zeroContext.userId = "user-1";
  capture.mockClear();
  startupContext.current = undefined;
  storage.clear();
  vi.mocked(localStorage.getItem).mockImplementation((key) => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => {
    storage.set(key, String(value));
  });
});

afterEach(cleanup);

describe("CircleCatchUpStrip", () => {
  it("records shown content after startup reveals the mounted strip", () => {
    const startup = $state({ pending: true });
    startupContext.current = startup;
    query.current = [row({ kind: "decision", text: "Ship the rewrite first" })];
    render(CircleCatchUpStrip, stripProps);
    expect(capture).not.toHaveBeenCalled();
    startup.pending = false;
    flushSync();
    expect(capture).toHaveBeenCalledWith(
      "circle_catch_up_shown",
      expect.objectContaining({
        target_circle_id: "team-1",
      }),
    );
  });

  it("renders nothing while the visit is still loading", () => {
    query.current = [row({ kind: "decision", text: "Ship the rewrite first" })];

    render(CircleCatchUpStrip, { ...stripProps, lastLookActivityId: undefined });

    expect(screen.queryByText("Since you last looked")).toBeNull();
    expect(screen.queryByText("What this circle has settled")).toBeNull();
    expect(capture).not.toHaveBeenCalled();
  });

  it("renders nothing while the memories are still loading", () => {
    query.loading = true;

    render(CircleCatchUpStrip, stripProps);

    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText("Since you last looked")).toBeNull();
  });

  it("renders nothing when the query fails or finds no catch-up line", () => {
    query.error = { message: "nope", name: "QueryError" };

    render(CircleCatchUpStrip, stripProps);

    expect(screen.queryByText("Since you last looked")).toBeNull();

    cleanup();
    query.error = undefined;
    query.current = [];

    render(CircleCatchUpStrip, stripProps);

    expect(screen.queryByText("Since you last looked")).toBeNull();
    expect(capture).not.toHaveBeenCalled();
  });

  it("links a line to its source post and captures the click", async () => {
    query.current = [
      row({
        kind: "decision",
        text: "Ship the settings rewrite first",
        provenance: { postId: "post-1" },
      }),
      row({ kind: "commitment", text: "Bruno posts the motion review" }),
    ];

    render(CircleCatchUpStrip, stripProps);

    const link = screen.getByRole("link", { name: /Ship the settings rewrite first/ });

    expect(link.getAttribute("href")).toContain("post-1");
    expect(screen.getByText("Bruno posts the motion review").closest("a")).toBeNull();

    await fireEvent.click(link);

    expect(capture).toHaveBeenCalledWith("circle_catch_up_clicked", {
      target_circle_id: "team-1",
      kind: "decision",
      source: "conversation",
    });
  });

  it("links a call line to its recap segment and names the call under it", async () => {
    query.current = [
      row({
        kind: "commitment",
        text: "Bruno sends the partner brief by tomorrow",
        provenance: {
          postId: "post-call",
          callSegmentSeq: 12,
          callSegmentStartMs: 754_000,
          call: {
            id: "call-1",
            postId: "post-call",
            title: "Partner sync",
            post: { aiGeneratedTitle: "Partner launch" },
          },
        },
      }),
    ];

    render(CircleCatchUpStrip, stripProps);

    const link = screen.getByRole("link", { name: /Bruno sends the partner brief by tomorrow/ });
    const href = new URL(link.getAttribute("href") ?? "", "https://app.test");

    expect(href.pathname).toBe(
      "/circles/design-systems/conversation/post-call/call/call-1/summary",
    );
    expect(href.searchParams.get("segment")).toBe("12");
    expect(href.searchParams.get("source")).toBe("citation");
    expect(screen.getByText("Call · Partner sync · 12:34")).toBeTruthy();

    await fireEvent.click(link);

    expect(capture).toHaveBeenCalledWith("circle_catch_up_clicked", {
      target_circle_id: "team-1",
      kind: "commitment",
      source: "call",
    });
  });

  it("captures one shown event per visit with the rendered kinds", () => {
    query.current = [
      row({ kind: "decision", text: "Ship the settings rewrite first" }),
      row({ kind: "work_state", text: "Fabia owns the launch notes" }),
    ];

    render(CircleCatchUpStrip, stripProps);

    expect(capture).toHaveBeenCalledExactlyOnceWith("circle_catch_up_shown", {
      target_circle_id: "team-1",
      line_count: 2,
      kinds: ["decision", "work_state"],
    });
  });

  it("shows what the circle has settled on a first visit", () => {
    query.current = [
      row({
        id: "decision-core",
        kind: "decision",
        text: "Ship the settings rewrite before the mobile shell",
        createdAt: Date.UTC(2026, 6, 1, 9),
        salience: "core",
      }),
      row({ kind: "decision", text: "Try the mobile shell behind a flag" }),
      row({ kind: "work_state", text: "Fabia owns the launch notes" }),
      row({ kind: "commitment", text: "Bruno posts the motion review" }),
    ];

    render(CircleCatchUpStrip, { ...stripProps, lastLookActivityId: null });

    expect(screen.getByRole("heading", { name: "What this circle has settled" })).toBeTruthy();
    expect(screen.queryByText("Since you last looked")).toBeNull();
    expect(screen.getByText("Ship the settings rewrite before the mobile shell")).toBeTruthy();
    expect(screen.queryByText("Try the mobile shell behind a flag")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(capture).toHaveBeenCalledExactlyOnceWith("circle_core_facts_shown", {
      target_circle_id: "team-1",
      line_count: 3,
      kinds: ["decision", "work_state", "commitment"],
    });
  });

  it("hides a dismissed line set and brings the strip back once the lines change", async () => {
    zeroContext.userId = "user-dismiss";
    query.current = [
      row({
        kind: "decision",
        text: "Ship the settings rewrite first",
        provenance: { postId: "post-1" },
      }),
    ];

    render(CircleCatchUpStrip, stripProps);

    await fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    expect(screen.queryByText("Since you last looked")).toBeNull();
    expect(capture).toHaveBeenCalledWith("circle_catch_up_dismissed", {
      target_circle_id: "team-1",
      line_count: 1,
    });

    cleanup();
    render(CircleCatchUpStrip, stripProps);

    expect(screen.queryByText("Since you last looked")).toBeNull();

    cleanup();
    query.current = [
      row({
        kind: "decision",
        text: "Ship the settings rewrite first",
        provenance: { postId: "post-2" },
      }),
    ];

    render(CircleCatchUpStrip, stripProps);

    expect(screen.getByText("Since you last looked")).toBeTruthy();
  });

  it("captures nothing twice for the same circle", async () => {
    query.current = [row({ kind: "decision", text: "Ship the settings rewrite first" })];

    const { rerender } = render(CircleCatchUpStrip, {
      ...stripProps,
      lastLookActivityId: null,
    });

    await rerender({ ...stripProps, circleId: "team-2", lastLookActivityId: null });
    await rerender({ ...stripProps, lastLookActivityId: null });

    expect(capture).toHaveBeenCalledTimes(2);
    expect(capture.mock.calls.map((call) => call[1].target_circle_id)).toEqual([
      "team-1",
      "team-2",
    ]);
  });
});
