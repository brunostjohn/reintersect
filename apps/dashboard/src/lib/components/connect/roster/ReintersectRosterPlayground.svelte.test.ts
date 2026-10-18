import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ReintersectRosterPlayground from "./ReintersectRosterPlayground.svelte";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class IntersectionObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    width: 624,
    height: 352,
    top: 0,
    right: 624,
    bottom: 352,
    left: 0,
    toJSON: () => ({}),
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Reintersect settings roster story fixtures", () => {
  it("renders settings sections for every connected circle", async () => {
    render(ReintersectRosterPlayground, { state: "multiple-peers" });

    expect(await screen.findAllByTestId("reintersect-roster-section")).toHaveLength(2);
    expect(
      screen.getByRole("heading", { name: m.connect_roster_title_reintersect({ name: "Acme" }) }),
    ).not.toBeNull();
    expect(
      screen.getByRole("heading", {
        name: m.connect_roster_title_reintersect({ name: "Northwind" }),
      }),
    ).not.toBeNull();
    expect(screen.getAllByRole("textbox")).toHaveLength(2);
  });

  it("filters the projected actor query and reports no matching people", async () => {
    render(ReintersectRosterPlayground, { state: "populated" });

    await fireEvent.input(await screen.findByRole("textbox"), { target: { value: "zzzz" } });

    expect(
      await screen.findByText(m.common_feedback_no_matches_for({ query: "zzzz" })),
    ).not.toBeNull();
  });

  it.each(["loading", "empty", "error"] as const)("renders the %s fixture", async (state) => {
    render(ReintersectRosterPlayground, { state });

    if (state === "loading") {
      expect(
        await screen.findByRole("status", { name: m.connect_roster_loading() }),
      ).not.toBeNull();
      expect(screen.queryByText(m.connect_roster_empty())).toBeNull();
    }
    if (state === "empty") expect(await screen.findByText(m.connect_roster_empty())).not.toBeNull();
    if (state === "error") {
      expect((await screen.findByRole("alert")).textContent).toContain(
        m.connect_roster_load_failed(),
      );
      expect(screen.getByRole("button", { name: m.common_actions_retry() })).not.toBeNull();
    }
  });

  it("removes every settings roster when the circle disconnects", async () => {
    const view = render(ReintersectRosterPlayground, { state: "multiple-peers" });

    expect(await screen.findAllByTestId("reintersect-roster-section")).toHaveLength(2);

    await view.rerender({ state: "disconnected" });
    await waitFor(() => expect(screen.queryByTestId("reintersect-roster-section")).toBeNull());
  });
});
