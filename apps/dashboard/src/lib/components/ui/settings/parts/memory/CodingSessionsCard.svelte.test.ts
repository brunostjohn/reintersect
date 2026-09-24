import type { CodingSessionRowData } from "./codingSessions";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CodingSessionsCard from "./CodingSessionsCard.svelte";
import { HOUR_MS } from "./codingSessions";

const refetch = vi.hoisted(() => vi.fn());

const query = vi.hoisted(() => ({
  current: [] as CodingSessionRowData[],
  loading: false,
  error: null as Error | null,
  refetch,
}));

vi.mock("@reintersect/zero", () => ({
  queries: { memories: { codingSessions: vi.fn() } },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => query,
}));

vi.mock("$lib/preferences", () => ({
  useAgentNoun: () => ({ lowerPlural: "agents" }),
}));

const session = (overrides: Partial<CodingSessionRowData> = {}): CodingSessionRowData => ({
  id: "session-1",
  host: "claudeCode",
  repositoryFullName: "reintersect/reintersect",
  branch: "dev",
  lastEventAt: Date.now() - HOUR_MS,
  ...overrides,
});

beforeEach(() => {
  query.current = [];
  query.loading = false;
  query.error = null;
  refetch.mockClear();
});

afterEach(cleanup);

describe("CodingSessionsCard", () => {
  it("lists sessions with their host, repository and branch", () => {
    query.current = [
      session(),
      session({ id: "session-2", host: "cursor", repositoryFullName: null, branch: null }),
    ];

    render(CodingSessionsCard);

    expect(screen.getByText("reintersect/reintersect")).toBeTruthy();
    expect(screen.getByText("dev")).toBeTruthy();
    expect(screen.getByText("Claude Code", { selector: "span" })).toBeTruthy();
    expect(screen.getByText("Cursor", { selector: "span" })).toBeTruthy();
    expect(screen.getByText("No repository")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("shows the skeleton while the first rows load", () => {
    query.loading = true;

    render(CodingSessionsCard);

    expect(screen.getByRole("status", { name: "Loading sessions" })).toBeTruthy();
  });

  it("offers a retry when the query errors with nothing cached", async () => {
    query.error = new Error("sync dropped");

    render(CodingSessionsCard);

    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("points at the install steps when there are no sessions", () => {
    render(CodingSessionsCard);

    expect(screen.getByText("No sessions yet")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Install the plugin" }).getAttribute("href")).toBe(
      "/settings/mcp",
    );
  });
});
