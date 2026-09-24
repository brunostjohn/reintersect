import type { ComponentProps } from "svelte";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import WorkspaceMemorySummary from "$lib/components/ui/settings/parts/agents/WorkspaceMemorySummary.svelte";

const NARRATIVE = "The workspace ships Reintersect from the dev branch.";

const renderSummary = (props: Partial<ComponentProps<typeof WorkspaceMemorySummary>> = {}) => {
  const onretry = vi.fn();

  render(WorkspaceMemorySummary, {
    props: { summary: "", updatedAt: null, status: "ready", onretry, ...props },
  });

  return onretry;
};

afterEach(cleanup);

describe("WorkspaceMemorySummary", () => {
  it("holds the panel's shape while the profile loads", () => {
    renderSummary({ status: "loading" });

    const panel = screen.getByRole("region", { name: "Workspace summary" });

    expect(panel.getAttribute("aria-busy")).toBe("true");
    expect(screen.getAllByTestId("summary-skeleton-line")).toHaveLength(3);
    expect(screen.queryByText(/Nothing yet/)).toBeNull();
    expect(screen.queryByText(/Updated/)).toBeNull();
  });

  it("names the problem and offers a retry when the profile could not be read", async () => {
    const onretry = renderSummary({ status: "failed" });

    expect(screen.getByText("Couldn't read the workspace summary.")).toBeTruthy();

    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(onretry).toHaveBeenCalledOnce();
  });

  it("says so plainly when nothing has been learned yet, and names what feeds it", () => {
    renderSummary();

    expect(screen.getByText(/Nothing yet/)).toBeTruthy();
    expect(screen.getByText("Conversations, posts and decisions here all feed it.")).toBeTruthy();
    expect(screen.queryByTestId("summary-skeleton-line")).toBeNull();
    expect(screen.queryByText(/Updated/)).toBeNull();
  });

  it("reads back the narrative and when it was written", () => {
    renderSummary({ summary: NARRATIVE, updatedAt: Date.now() - 3 * 60 * 60 * 1000 });

    expect(screen.getByText(NARRATIVE)).toBeTruthy();
    expect(screen.getByText(/Updated/)).toBeTruthy();
  });
});
