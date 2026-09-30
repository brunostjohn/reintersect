import type { UpcomingCall } from "./types";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import UpcomingCalls from "./UpcomingCalls.svelte";
import { manyUpcomingCalls, upcomingFixtures } from "./upcomingFixtures";

const zero = vi.hoisted(() => ({ calls: [] as readonly unknown[] }));

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: () => ({ flagValue: true }),
}));

vi.mock("@reintersect/zero", () => ({
  queries: { calls: { upcomingForMember: vi.fn() } },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({
    get current() {
      return zero.calls;
    },
  }),
}));

const show = (calls: readonly UpcomingCall[]) => {
  zero.calls = calls;
  render(UpcomingCalls);
};

afterEach(() => {
  cleanup();
});

describe("UpcomingCalls", () => {
  it("renders nothing without calls", () => {
    show([]);

    expect(screen.queryByRole("heading", { name: "Upcoming" })).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("puts live calls first and links each call to its conversation", () => {
    const fixtures = upcomingFixtures(Date.now());

    show([fixtures.later, fixtures.tomorrow, fixtures.live, fixtures.soon]);

    const links = screen.getAllByRole("link");

    expect(screen.getByRole("heading", { name: "Upcoming" })).toBeTruthy();
    expect(links.map((link) => link.textContent?.trim())).toStrictEqual([
      "Import retries keep failing",
      "Pricing page before the beta opens",
      "Rollout go/no-go",
      "Quarterly planning",
    ]);
    expect(screen.getByText("Live now · 3 in it")).toBeTruthy();
    expect(screen.getByText("Onboarding checklist rollout")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Join" })).toHaveLength(2);
    expect(links[2]?.getAttribute("href")).toBe(
      "/circles/product/conversation/post-1?call=call-scheduled",
    );
  });

  it("leaves answering to the call card in the conversation", () => {
    show([upcomingFixtures(Date.now()).tomorrow]);

    expect(screen.queryByRole("button", { name: "Going" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Your answer" })).toBeNull();
  });

  it("tucks every call after the first three behind one toggle", async () => {
    show(manyUpcomingCalls(Date.now()));

    const toggle = screen.getByRole("button", { name: "See 5 more calls" });

    expect(screen.getAllByRole("link")).toHaveLength(8);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");

    await fireEvent.click(toggle);

    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.textContent?.trim()).toBe("Show fewer");
  });

  it("shows no toggle for three calls or fewer", () => {
    const fixtures = upcomingFixtures(Date.now());

    show([fixtures.live, fixtures.soon, fixtures.tomorrow]);

    expect(screen.queryByRole("button", { name: /more call/ })).toBeNull();
  });
});
