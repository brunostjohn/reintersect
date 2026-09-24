// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { Option } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import CronsDevToolsPanel from "$lib/devtools/CronsDevToolsPanel.svelte";

const mocks = vi.hoisted(() => ({
  crons: { current: [] as ReadonlyArray<unknown> },
  mutate: vi.fn(),
  refetch: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("$lib/devtools/cronsDevClient", () => ({ devCronsClient: {} }));

vi.mock("$lib/effect/client", () => ({
  eq: {
    mutationOptions: (options: unknown) => options,
    queryOptions: (options: unknown) => options,
  },
}));

vi.mock("svelte-sonner", () => ({
  toast: { error: mocks.toastError, success: mocks.toastSuccess },
}));

vi.mock("@tanstack/svelte-query", () => ({
  createMutation: () => ({ isPending: false, mutate: mocks.mutate, variables: undefined }),
  createQuery: () => ({
    get data() {
      return mocks.crons.current;
    },
    error: undefined,
    refetch: mocks.refetch,
  }),
}));

const NIGHTLY = {
  schedulerId: "consolidate-agent-memory-nightly",
  jobId: "consolidate-agent-memory",
  pattern: "45 22 * * *",
  timeZone: "America/Los_Angeles",
  nextRunAt: Date.now() + 3_600_000,
  hasScheduler: true,
  lastRun: Option.some({
    id: "f1",
    state: "failed" as const,
    finishedOn: Date.now() - 60_000,
    failedReason: Option.some("boom"),
  }),
};

const GRANOLA = {
  schedulerId: "poll-granola-notes-frequent",
  jobId: "poll-granola-notes",
  pattern: "0,15,30,45 * * * *",
  timeZone: "America/Los_Angeles",
  nextRunAt: Date.now() + 600_000,
  hasScheduler: false,
  lastRun: Option.none(),
};

afterEach(cleanup);

describe("CronsDevToolsPanel", () => {
  it("renders a row per cron with its schedule and last run", () => {
    mocks.crons.current = [NIGHTLY, GRANOLA];

    render(CronsDevToolsPanel);

    expect(screen.getByText("consolidate-agent-memory-nightly")).toBeTruthy();
    expect(screen.getByText("45 22 * * *")).toBeTruthy();
    expect(screen.getByText("failed")).toBeTruthy();
    expect(screen.getByText("boom")).toBeTruthy();
    expect(screen.getByText("poll-granola-notes-frequent")).toBeTruthy();
    expect(screen.getByText("no scheduler")).toBeTruthy();
    expect(screen.getByText("never")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Run now" })).toHaveLength(2);
  });

  it("enqueues the selected cron, toasts the job id, and refreshes the rows", async () => {
    mocks.crons.current = [NIGHTLY];
    mocks.mutate.mockImplementation(
      (
        schedulerId: string,
        handlers: { onSettled: () => void; onSuccess: (result: { id: string }) => void },
      ) => {
        handlers.onSuccess({ id: `consolidate-agent-memory-${schedulerId}` });
        handlers.onSettled();
      },
    );

    render(CronsDevToolsPanel);
    await fireEvent.click(screen.getByRole("button", { name: "Run now" }));

    expect(mocks.mutate).toHaveBeenCalledWith(
      "consolidate-agent-memory-nightly",
      expect.anything(),
    );
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      "Enqueued consolidate-agent-memory-consolidate-agent-memory-nightly",
    );
    expect(mocks.refetch).toHaveBeenCalled();
  });
});
