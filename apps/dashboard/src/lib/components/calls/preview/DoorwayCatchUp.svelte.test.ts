import type { CallLiveState } from "$lib/components/calls/types";
import { QueryClient } from "@tanstack/svelte-query";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NORTHWIND_OVERDUE } from "$lib/components/calls/relationships/relationshipFixtures";
import {
  CATCH_UP_SELF_MEMBER_ID,
  LIVE_FIXTURES,
} from "$lib/components/calls/stage/live/catchUpFixtures";
import DoorwayCatchUp from "./DoorwayCatchUp.test.svelte";

const capture = vi.hoisted(() => vi.fn());

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

const mounted = new Set<() => Promise<void>>();

const render = (source: (callId: string) => Promise<CallLiveState>, client?: QueryClient) => {
  const target = document.createElement("div");

  document.body.append(target);

  const component = mount(DoorwayCatchUp, {
    target,
    props: { callId: "call-1", selfMemberId: CATCH_UP_SELF_MEMBER_ID, source, client },
  });

  flushSync();

  const dispose = async () => {
    mounted.delete(dispose);
    await unmount(component);
    target.remove();
  };

  mounted.add(dispose);

  return { target, dispose };
};

const resolving = (live: CallLiveState) => vi.fn(() => Promise.resolve(live));

const onPhone = () => {
  const mediaQuery = window.matchMedia("");

  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...mediaQuery,
    media: query,
    matches: query.includes("max-width: 767px"),
  }));
};

afterEach(async () => {
  for (const dispose of [...mounted]) await dispose();
  capture.mockClear();
  vi.restoreAllMocks();
});

describe("DoorwayCatchUp", () => {
  it("renders nothing while the room's state loads", async () => {
    const source = vi.fn(() => new Promise<CallLiveState>(() => undefined));
    const { target } = render(source);

    await vi.waitFor(() => expect(source).toHaveBeenCalledTimes(1));
    flushSync();

    expect(target.textContent?.trim()).toBe("");
  });

  it("renders nothing when the call has nothing to catch up on", async () => {
    const source = resolving(LIVE_FIXTURES.nothingMissed);
    const { target } = render(source);

    await vi.waitFor(() => expect(source).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    flushSync();

    expect(target.textContent?.trim()).toBe("");
    expect(capture).not.toHaveBeenCalled();
  });

  it("renders nothing when the room couldn't be read", async () => {
    const source = vi.fn(() => Promise.reject(new Error("unavailable")));
    const { target } = render(source);

    await vi.waitFor(() => expect(source).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    flushSync();

    expect(target.textContent?.trim()).toBe("");
  });

  it("shows the call so far and reports it once", async () => {
    const source = resolving(LIVE_FIXTURES.fiveLines);
    const { target } = render(source);

    await vi.waitFor(() => expect(target.textContent).toContain("So far in this meeting"));

    expect(target.textContent).toContain("on the pricing page now");
    expect(target.querySelectorAll("ol > li")).toHaveLength(5);
    expect(source).toHaveBeenCalledWith("call-1");
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith("call_catch_up_shown", {
      call_id: "call-1",
      catch_up_surface: "doorway",
      line_count: 5,
    });
  });

  it("reports the kind of line that was opened", async () => {
    const { target } = render(resolving(LIVE_FIXTURES.oneLine));

    await vi.waitFor(() => expect(target.querySelector("ol > li button")).not.toBeNull());
    target.querySelector<HTMLButtonElement>("ol > li button")?.click();

    expect(capture).toHaveBeenCalledWith("call_catch_up_opened", {
      call_id: "call-1",
      kind: "agreement",
    });
  });

  it("shows how much is still open from last time on its own", async () => {
    const { target } = render(resolving(LIVE_FIXTURES.stillOpenOnly));

    await vi.waitFor(() => expect(target.textContent).toContain("3 still open from last time"));
    expect(target.textContent).not.toContain("So far in this meeting");
    expect(capture).not.toHaveBeenCalledWith("call_catch_up_shown", expect.anything());
  });

  it("adds the count under the call so far", async () => {
    const { target } = render(resolving(LIVE_FIXTURES.fiveLinesStillOpen));

    await vi.waitFor(() => expect(target.textContent).toContain("2 still open from last time"));
    expect(target.textContent).toContain("So far in this meeting");
  });

  it("says nothing about the list once everything is covered", async () => {
    const source = resolving(LIVE_FIXTURES.allCovered);
    const { target } = render(source);

    await vi.waitFor(() => expect(source).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    flushSync();

    expect(target.textContent?.trim()).toBe("");
  });

  it("reads the room again on every visit instead of a cached count", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { refetchOnMount: false, gcTime: 86_400_000 } },
    });
    const source = resolving(LIVE_FIXTURES.stillOpenOnly);
    const first = render(source, client);

    await vi.waitFor(() => expect(first.target.textContent).toContain("still open"));
    await first.dispose();

    const second = render(source, client);

    await vi.waitFor(() => expect(source).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(second.target.textContent).toContain("still open"));
  });

  it("keeps a phone card to two lines and the rest behind a count", async () => {
    onPhone();

    const { target } = render(resolving(LIVE_FIXTURES.fiveLines));

    await vi.waitFor(() => expect(target.textContent).toContain("See 3 more"));
    expect(target.querySelectorAll("ol > li")).toHaveLength(2);
    expect(
      [...target.querySelectorAll("button")]
        .find((button) => button.textContent?.includes("See 3 more"))
        ?.getAttribute("aria-haspopup"),
    ).toBe("dialog");
  });

  it("never hides a single line on a phone", async () => {
    onPhone();

    const { target } = render(resolving(LIVE_FIXTURES.threeLines));

    await vi.waitFor(() => expect(target.querySelectorAll("ol > li")).toHaveLength(3));
    expect(target.textContent).not.toMatch(/See \d+ more/u);
  });

  it("adds what the circle knows about the guests' company, even before the call starts", async () => {
    const target = document.createElement("div");
    const source = resolving(LIVE_FIXTURES.nothingMissed);

    document.body.append(target);

    const component = mount(DoorwayCatchUp, {
      target,
      props: {
        callId: "call-1",
        selfMemberId: CATCH_UP_SELF_MEMBER_ID,
        source,
        live: false,
        relationships: { relationships: [NORTHWIND_OVERDUE], guests: [] },
      },
    });

    mounted.add(async () => {
      await unmount(component);
      target.remove();
    });

    await vi.waitFor(() => expect(target.textContent).toContain("Last time with Northwind"));

    expect(source).not.toHaveBeenCalled();
    expect(target.textContent).toContain("They owe you");
    expect(target.textContent).toContain("Alex will send the SOC 2 Type II report");
    expect(target.textContent).toContain("Overdue");
    expect(target.textContent).toContain("You owe them");
    expect(capture).toHaveBeenCalledWith("call_relationship_shown", {
      relationship_surface: "doorway",
      line_count: 3,
      overdue: true,
    });
  });
});
