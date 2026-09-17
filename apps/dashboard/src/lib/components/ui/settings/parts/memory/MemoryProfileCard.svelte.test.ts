import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MemoryProfileCard from "./MemoryProfileCard.svelte";

interface ProfileRow {
  readonly id: string;
  readonly summary: string;
  readonly summaryKind: string | null;
  readonly summarizedAt: number | null;
}

const refetch = vi.hoisted(() => vi.fn());
const capture = vi.hoisted(() => vi.fn());

const query = vi.hoisted(() => ({
  current: undefined as unknown,
  loading: false,
  incompleteWithData: false,
  error: null as unknown,
  refetch,
}));

vi.mock("@reintersect/zero", () => ({
  queries: { memories: { profile: vi.fn() } },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => query,
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));

const profileRow = (overrides: Partial<ProfileRow> = {}): ProfileRow => ({
  id: "profile-1",
  summary: "Bruno leads the design system work.",
  summaryKind: "model",
  summarizedAt: Date.now(),
  ...overrides,
});

const cardProps = {
  memoryScope: "personal",
  heading: "What your agents know about you",
  blurb: "Drawn from your private conversations.",
} as const;

beforeEach(() => {
  query.current = undefined;
  query.loading = false;
  query.incompleteWithData = false;
  query.error = null;
  refetch.mockClear();
  capture.mockClear();
});

afterEach(cleanup);

describe("MemoryProfileCard", () => {
  it("renders the summary as paragraphs with consecutive bullets as one list", () => {
    query.current = profileRow({
      summary: "Bruno: what's known so far\n- Leads the design system\n- Wants the code first",
      summaryKind: "fallback",
    });

    render(MemoryProfileCard, cardProps);

    expect(screen.getByText("Bruno: what's known so far").tagName).toBe("P");
    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Leads the design system",
      "Wants the code first",
    ]);
    expect(screen.getByText(/A plain list for now/)).toBeTruthy();
  });

  it("keeps the settling note out of a written-up profile and dates it instead", () => {
    query.current = profileRow();

    render(MemoryProfileCard, cardProps);

    expect(screen.queryByText(/A plain list for now/)).toBeNull();
    expect(screen.getByText(/^Updated /)).toBeTruthy();
  });

  it("shows the empty state when the row exists with no summary yet", () => {
    query.current = profileRow({ summary: "", summaryKind: null, summarizedAt: null });

    render(MemoryProfileCard, cardProps);

    expect(screen.getByRole("heading", { name: "Nothing yet" })).toBeTruthy();
    expect(screen.queryByText(/^Updated /)).toBeNull();
  });

  it("offers a retry when the query fails", async () => {
    query.error = new Error("nope");

    render(MemoryProfileCard, cardProps);

    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(refetch).toHaveBeenCalledOnce();
  });

  it("captures one view per card with the profile state", () => {
    query.current = profileRow();

    render(MemoryProfileCard, cardProps);

    expect(capture).toHaveBeenCalledExactlyOnceWith("agent_memory_page_viewed", {
      scope: "personal",
      target_circle_id: undefined,
      has_profile: true,
      summary_kind: "model",
    });
  });

  it("waits for the circle id before reading or capturing", () => {
    render(MemoryProfileCard, {
      memoryScope: "circle",
      heading: "What your agents know about this circle",
      blurb: "Drawn from this circle's conversations.",
    });

    expect(screen.getByRole("status", { name: "Loading memory" })).toBeTruthy();
    expect(capture).not.toHaveBeenCalled();
  });
});
