import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import RecapDecisionRow from "./RecapDecisionRow.svelte";

const LINK = { title: "Launch the importer on Thursday", href: "#decision-decision-1" };

afterEach(() => {
  cleanup();
});

describe("RecapDecisionRow", () => {
  it("offers to make a decision and starts it with the make mode", async () => {
    const ondecide = vi.fn();

    render(RecapDecisionRow, { props: { row: { state: "make", pending: false }, ondecide } });
    await fireEvent.click(screen.getByRole("button", { name: "Make it a decision" }));

    expect(ondecide).toHaveBeenCalledWith("make");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("links to a current decision without an action", () => {
    render(RecapDecisionRow, { props: { row: { state: "open", ...LINK }, ondecide: vi.fn() } });

    const link = screen.getByRole("link");

    expect(link.getAttribute("href")).toBe(LINK.href);
    expect(link.textContent).toContain("Decision: Launch the importer on Thursday");
    expect(link.textContent).toContain("Open");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers an update for a decision older than the call", async () => {
    const ondecide = vi.fn();

    render(RecapDecisionRow, {
      props: { row: { state: "update", pending: false, ...LINK }, ondecide },
    });
    await fireEvent.click(screen.getByRole("button", { name: "Update the decision" }));

    expect(ondecide).toHaveBeenCalledWith("update");
    expect(screen.getByRole("link").textContent).not.toContain("Open");
  });

  it("links to an older decision without an update when no handler is given", () => {
    render(RecapDecisionRow, { props: { row: { state: "update", pending: false, ...LINK } } });

    expect(screen.getByRole("link").getAttribute("href")).toBe(LINK.href);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows the work in progress instead of the action while a run is going", () => {
    render(RecapDecisionRow, {
      props: { row: { state: "update", pending: true, ...LINK }, ondecide: vi.fn() },
    });

    expect(screen.getByRole("status").textContent).toContain("Working on the decision…");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
