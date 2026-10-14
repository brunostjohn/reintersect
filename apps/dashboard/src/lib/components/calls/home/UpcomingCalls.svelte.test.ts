import type { UpcomingCall, UpcomingCallRow, UpcomingMirror } from "./types";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { goto } from "$app/navigation";
import UpcomingCalls from "./UpcomingCalls.svelte";
import {
  manyUpcomingCalls,
  upcomingFixtures,
  upcomingMirrorFixtures,
  upcomingPairFixture,
  upcomingSharedCircle,
} from "./upcomingFixtures";

const zero = vi.hoisted(() => ({
  calls: [] as readonly unknown[],
  mirrors: [] as readonly unknown[],
  connected: [] as readonly unknown[],
}));

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-story" }),
}));

vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: () => ({ flagValue: true }),
}));

vi.mock("@reintersect/zero", () => ({
  queries: {
    calls: {
      upcomingForMember: vi.fn(() => "calls.upcomingForMember"),
      upcomingMirrorsForMember: vi.fn(() => "calls.upcomingMirrorsForMember"),
    },
    connect: { mine: vi.fn(() => "connect.mine") },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => unknown) => ({
    get current() {
      const name = query();

      if (name === "connect.mine") return zero.connected;

      return name === "calls.upcomingMirrorsForMember" ? zero.mirrors : zero.calls;
    },
  }),
}));

interface ShowOptions {
  readonly mirrors?: readonly UpcomingMirror[];
  readonly connected?: readonly unknown[];
}

const show = (
  calls: readonly (UpcomingCall | UpcomingCallRow)[],
  { mirrors = [], connected = [] }: ShowOptions = {},
) => {
  zero.calls = calls;
  zero.mirrors = mirrors;
  zero.connected = connected;
  render(UpcomingCalls);
};

const linkTitles = () => screen.getAllByRole("link").map((link) => link.textContent?.trim());

const disconnectedCopy = (teamId: string) => ({
  id: teamId,
  connectPeer: {
    id: `${teamId}-peer`,
    kind: "reintersect",
    role: "peer",
    status: "disconnected",
    displayName: "Northwind",
    avatarUrl: null,
    organizationId: null,
    statusReason: "disconnected_by_host",
    disconnectedAt: 0,
    updatedAt: 0,
    connection: { peers: [] },
  },
});

afterEach(() => {
  cleanup();
  vi.mocked(goto).mockClear();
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

  it("leaves out the calls of a read-only connected copy", () => {
    const fixtures = upcomingFixtures(Date.now());

    show([fixtures.live, fixtures.soon, fixtures.tomorrow], {
      connected: [disconnectedCopy("team-product")],
    });

    expect(linkTitles()).toStrictEqual(["Import retries keep failing"]);
    expect(screen.getAllByRole("button", { name: "Join" })).toHaveLength(1);
  });

  it("renders nothing when every call is in a read-only connected copy", () => {
    const fixtures = upcomingFixtures(Date.now());

    show([fixtures.soon, fixtures.tomorrow], { connected: [disconnectedCopy("team-product")] });

    expect(screen.queryByRole("heading", { name: "Upcoming" })).toBeNull();
  });

  it("shows no toggle for three calls or fewer", () => {
    const fixtures = upcomingFixtures(Date.now());

    show([fixtures.live, fixtures.soon, fixtures.tomorrow]);

    expect(screen.queryByRole("button", { name: /more call/ })).toBeNull();
  });
});

describe("UpcomingCalls with a planned call between two people", () => {
  it("names the other person and links to the conversation with them", () => {
    const nowMs = Date.now();

    show([upcomingPairFixture({ nowMs, startsInMs: 26 * 60 * 60_000 })]);

    const link = screen.getByRole("link", { name: "Call with Sam Lovelace" });

    expect(link.getAttribute("href")).toBe("/people/member-sam");
    expect(link.closest("li")?.dataset.callKind).toBe("pair");
    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
  });

  it("keeps the call's own name and joins through the call between the two", async () => {
    const nowMs = Date.now();

    show([upcomingPairFixture({ nowMs, startsInMs: 8 * 60_000, title: "Launch check-in" })]);

    await fireEvent.click(screen.getByRole("button", { name: "Join" }));

    expect(screen.getByRole("link", { name: "Launch check-in" })).toBeTruthy();
    expect(screen.getByText("Call with Sam Lovelace")).toBeTruthy();
    expect(goto).toHaveBeenCalledWith("/people/member-sam/call/call-pair", {
      state: { callEntry: { skipPreview: false, source: "home" } },
    });
  });
});

describe("UpcomingCalls with calls hosted by a connected workspace", () => {
  const nowMs = Date.now();
  const fixtures = upcomingFixtures(nowMs);
  const mirrors = upcomingMirrorFixtures(nowMs);

  it("merges hosted calls into one list, live first, then by start time", () => {
    show([fixtures.later, fixtures.tomorrow, fixtures.live, fixtures.soon], {
      mirrors: [mirrors.later, mirrors.soon, mirrors.live],
      connected: [upcomingSharedCircle("active")],
    });

    expect(linkTitles()).toStrictEqual([
      "Import retries keep failing",
      "Pricing review with Rocicorp",
      "Pricing page before the beta opens",
      "Replication lag walkthrough",
      "Rollout go/no-go",
      "Quarterly planning with Rocicorp",
      "Quarterly planning",
    ]);
  });

  it("names the host workspace on hosted calls only and links to the conversation", () => {
    show([fixtures.live], {
      mirrors: [mirrors.live],
      connected: [upcomingSharedCircle("active")],
    });

    const hosted = screen.getByRole("link", { name: "Pricing review with Rocicorp" });
    const row = hosted.closest("li");

    expect(row?.dataset.callKind).toBe("mirror");
    expect(screen.getByText("Rocicorp").closest("li")).toBe(row);
    expect(screen.getAllByText("Live now · 3 in it")).toHaveLength(2);
    expect(hosted.getAttribute("href")).toBe(
      "/circles/sync-partnership/conversation/post-1?call=mirror-live",
    );
  });

  it("joins a hosted call through the call route with the mirror's id", async () => {
    show([], { mirrors: [mirrors.live], connected: [upcomingSharedCircle("active")] });

    await fireEvent.click(screen.getByRole("button", { name: "Join" }));

    expect(goto).toHaveBeenCalledWith(
      "/circles/sync-partnership/conversation/post-1/call/mirror-live",
      { state: { callEntry: { skipPreview: false, source: "home" } } },
    );
  });

  it("leaves hosted calls out once the host leaves the connection", () => {
    show([fixtures.live], {
      mirrors: [mirrors.live, mirrors.soon],
      connected: [upcomingSharedCircle("disconnected")],
    });

    expect(linkTitles()).toStrictEqual(["Import retries keep failing"]);
  });

  it("waits for the circle's connection before listing hosted calls", () => {
    show([], { mirrors: [mirrors.live, mirrors.soon] });

    expect(screen.queryByRole("heading", { name: "Upcoming" })).toBeNull();
  });
});
