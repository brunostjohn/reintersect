import type { ComponentProps } from "svelte";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import WorkspaceCodingAgents from "$lib/components/ui/settings/parts/agents/WorkspaceCodingAgents.svelte";

const DAY_MS = 86_400_000;

const EMPTY_TOTALS = { contributorCount: 0, repositoryCount: 0, sessionCount: 0 };

const repository = (index: number, fullName: string) => ({
  repositoryId: String(index),
  fullName,
  branchCount: index,
  sessionCount: index * 2,
  contributorCount: 1,
  lastActivityAt: Date.now() - index * DAY_MS,
  hosts: [{ host: "claudeCode" as const, sessionCount: index * 2 }],
});

const APP = {
  repositoryId: "1",
  fullName: "reintersect/app",
  branchCount: 24,
  sessionCount: 61,
  contributorCount: 4,
  lastActivityAt: Date.now() - DAY_MS,
  hosts: [
    { host: "claudeCode" as const, sessionCount: 48 },
    { host: "cursor" as const, sessionCount: 13 },
  ],
};

const renderAgents = (props: Partial<ComponentProps<typeof WorkspaceCodingAgents>> = {}) => {
  const onretry = vi.fn();

  render(WorkspaceCodingAgents, {
    props: {
      repositories: [],
      totals: EMPTY_TOTALS,
      status: "ready",
      onretry,
      ...props,
    },
  });

  return onretry;
};

afterEach(cleanup);

describe("WorkspaceCodingAgents", () => {
  it("holds its rows while the counts load", () => {
    renderAgents({ status: "loading" });

    const panel = screen.getByRole("region", { name: "Coding agents" });

    expect(panel.getAttribute("aria-busy")).toBe("true");
    expect(screen.getAllByTestId("coding-skeleton-row")).toHaveLength(3);
    expect(screen.queryByText(/contributed/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Install the plugin" })).toBeNull();
  });

  it("names the problem and offers a retry when the counts could not be read", async () => {
    const onretry = renderAgents({ status: "failed" });

    expect(screen.getByText("Couldn't read the workspace counts.")).toBeTruthy();

    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(onretry).toHaveBeenCalledOnce();
  });

  it("says nobody has contributed yet and points at the plugin", () => {
    renderAgents();

    expect(screen.getByText("No one has contributed to this workspace's memory yet.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Install the plugin" }).getAttribute("href")).toBe(
      "/settings/mcp",
    );
  });

  it("counts the workspace's members and repositories in one line", () => {
    renderAgents({
      repositories: [APP],
      totals: { contributorCount: 5, repositoryCount: 4, sessionCount: 79 },
    });

    expect(screen.getByText("5 members have contributed, across 4 repositories.")).toBeTruthy();
  });

  it("reads a single contributor and a single repository as one", () => {
    renderAgents({
      repositories: [APP],
      totals: { contributorCount: 1, repositoryCount: 1, sessionCount: 3 },
    });

    expect(screen.getByText("1 member has contributed, across 1 repository.")).toBeTruthy();
  });

  it("gives each repository its branches, sessions, people and hosts", () => {
    renderAgents({
      repositories: [APP],
      totals: { contributorCount: 4, repositoryCount: 1, sessionCount: 61 },
    });

    expect(screen.getByText("reintersect/app")).toBeTruthy();
    expect(screen.getByText("24 branches")).toBeTruthy();
    expect(screen.getByText("61 sessions")).toBeTruthy();
    expect(screen.getByText("4 people")).toBeTruthy();
    expect(screen.getByText("Claude Code sessions")).toBeTruthy();
    expect(screen.getByText("Cursor sessions")).toBeTruthy();
  });

  it("never names a branch", () => {
    renderAgents({
      repositories: [APP],
      totals: { contributorCount: 4, repositoryCount: 1, sessionCount: 61 },
    });

    expect(screen.queryByText(/dev/)).toBeNull();
  });

  it("holds the long tail behind one control", async () => {
    renderAgents({
      repositories: Array.from({ length: 11 }, (_, index) =>
        repository(index + 1, `reintersect/repo-${index + 1}`),
      ),
      totals: { contributorCount: 5, repositoryCount: 11, sessionCount: 121 },
    });

    expect(screen.queryByText("reintersect/repo-9")).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Show 3 more repositories" }));

    expect(screen.getByText("reintersect/repo-9")).toBeTruthy();
  });
});
