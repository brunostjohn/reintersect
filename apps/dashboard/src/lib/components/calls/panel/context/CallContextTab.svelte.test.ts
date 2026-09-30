import type { ComponentProps } from "svelte";
import type {
  CallContextTabArgs,
  CallEcho,
  CallNudgeOutcome,
  DoItStart,
} from "$lib/components/calls/types";
import type { CallContext } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ECHO_FIXTURES, ECHO_LIST } from "$lib/components/calls/echo/echoFixtures";
import { STORY_AGENDA, STORY_DO_ITS } from "$lib/components/calls/stories/liveFixtures";
import CallContextTab from "./CallContextTab.test.svelte";
import { EMPTY_CONTEXT, STORY_CONTEXT, STORY_CONTEXT_WITHOUT_LAST_CALL } from "./contextFixtures";
import { CALL_CONTEXT_PRESENCE_DEBOUNCE_MS } from "./useCallContext.svelte";

const capture = vi.hoisted(() => vi.fn());

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

type TabProps = ComponentProps<typeof CallContextTab>;

const mounted: Array<() => Promise<void>> = [];

const render = (initial: Omit<TabProps, "callId">) => {
  const props = $state<TabProps>({ callId: "call-1", ...initial });
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(CallContextTab, { target, props });
  flushSync();

  mounted.push(async () => {
    await unmount(component);
    target.remove();
  });

  return { props, target };
};

const argsFor = (
  memberIds: readonly string[],
  live: Partial<Omit<CallContextTabArgs, "memberIds">> = {},
): CallContextTabArgs => ({
  memberIds,
  echoes: [],
  agenda: null,
  ...live,
});

const resolving = (context: CallContext) => vi.fn(() => Promise.resolve(context));

afterEach(async () => {
  for (const dispose of mounted.splice(0)) await dispose();
  capture.mockClear();
  vi.useRealTimers();
});

describe("CallContextTab", () => {
  it("renders nothing while the context loads", async () => {
    const source = vi.fn(() => new Promise<CallContext>(() => undefined));
    const { target } = render({ args: argsFor(["member-1"]), source });

    await vi.waitFor(() => expect(source).toHaveBeenCalledTimes(1));
    flushSync();

    expect(target.textContent?.trim()).toBe("");
  });

  it("says it couldn't load and tries again on request", async () => {
    const source = vi
      .fn<(callId: string) => Promise<CallContext>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(STORY_CONTEXT);
    const { target } = render({ args: argsFor(["member-1"]), source });

    await vi.waitFor(() =>
      expect(target.querySelector("[role='alert']")?.textContent).toContain(
        "Couldn't load the context. Try again.",
      ),
    );
    [...target.querySelectorAll("button")]
      .find((node) => node.textContent?.trim() === "Try again")
      ?.click();

    await vi.waitFor(() => expect(target.textContent).toContain("Settled"));
    expect(source).toHaveBeenCalledTimes(2);
  });

  it("explains an empty context", async () => {
    const { target } = render({ args: argsFor(["member-1"]), source: resolving(EMPTY_CONTEXT) });

    await vi.waitFor(() => expect(target.textContent).toContain("Nothing to bring in yet."));
    expect(capture).not.toHaveBeenCalledWith("call_context_shown", expect.anything());
  });

  it("shows each section with content and reports it once", async () => {
    const { target } = render({ args: argsFor(["member-1"]), source: resolving(STORY_CONTEXT) });

    await vi.waitFor(() => expect(target.textContent).toContain("Last call"));
    const headings = [...target.querySelectorAll("h3")].map((node) => node.textContent?.trim());

    expect(headings).toEqual(["Settled", "Open", "Last call"]);
    expect(target.textContent).toContain("Checklist ships behind a flag");
    expect(target.textContent).toContain("Yours from that call");
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith("call_context_shown", {
      call_id: "call-1",
      settled_count: 4,
      owner_count: 2,
      open_count: 3,
      has_last_call: true,
    });
  });

  it("hides the last call section when there wasn't one", async () => {
    const { target } = render({
      args: argsFor(["member-1"]),
      source: resolving(STORY_CONTEXT_WITHOUT_LAST_CALL),
    });

    await vi.waitFor(() => expect(target.textContent).toContain("Open"));
    expect(target.textContent).not.toContain("Last call");
  });

  it("shows three settled rows until asked for all of them", async () => {
    const { target } = render({ args: argsFor(["member-1"]), source: resolving(STORY_CONTEXT) });

    await vi.waitFor(() => expect(target.textContent).toContain("Show all 4"));
    const settled = () => target.querySelectorAll('ul[aria-label="What\'s settled"] > li');

    expect(settled()).toHaveLength(3);
    [...target.querySelectorAll("button")]
      .find((node) => node.textContent?.includes("Show all"))
      ?.click();
    flushSync();

    expect(settled()).toHaveLength(4);
    expect(target.textContent).toContain("Show fewer");
  });

  it("reports which kind of row was opened", async () => {
    const { target } = render({ args: argsFor(["member-1"]), source: resolving(STORY_CONTEXT) });

    await vi.waitFor(() => expect(target.textContent).toContain("Last call"));
    const lastCall = target.querySelector<HTMLAnchorElement>(
      "a[href='/circles/launch/conversation/post-story/call/call-previous/summary']",
    );

    lastCall?.addEventListener("click", (event) => event.preventDefault());
    lastCall?.click();

    expect(capture).toHaveBeenCalledWith("call_context_clicked", {
      call_id: "call-1",
      kind: "last_call",
    });
  });

  it("refetches once after a burst of joins and ignores a reshuffle", async () => {
    vi.useFakeTimers();
    const source = resolving(STORY_CONTEXT);
    const { props } = render({ args: argsFor(["member-1"]), source });

    await vi.waitFor(() => expect(source).toHaveBeenCalledTimes(1));

    props.args = argsFor(["member-1", "member-2"]);
    flushSync();
    await vi.advanceTimersByTimeAsync(CALL_CONTEXT_PRESENCE_DEBOUNCE_MS / 2);
    props.args = argsFor(["member-3", "member-1", "member-2"]);
    flushSync();
    await vi.advanceTimersByTimeAsync(CALL_CONTEXT_PRESENCE_DEBOUNCE_MS / 2);

    expect(source).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(CALL_CONTEXT_PRESENCE_DEBOUNCE_MS);

    expect(source).toHaveBeenCalledTimes(2);

    props.args = argsFor(["member-2", "member-3", "member-1"]);
    flushSync();
    await vi.advanceTimersByTimeAsync(CALL_CONTEXT_PRESENCE_DEBOUNCE_MS * 2);

    expect(source).toHaveBeenCalledTimes(2);
  });

  it("stays quiet when memory extras are off", async () => {
    const source = resolving(STORY_CONTEXT);
    const { target } = render({ args: argsFor(["member-1"]), enabled: false, source });

    await Promise.resolve();
    flushSync();

    expect(source).not.toHaveBeenCalled();
    expect(target.textContent?.trim()).toBe("");
  });

  it("lists the room's echoes under Now, newest first, above memory", async () => {
    const { target } = render({
      args: argsFor(["member-1"], { echoes: ECHO_LIST }),
      source: resolving(STORY_CONTEXT),
    });

    await vi.waitFor(() => expect(target.textContent).toContain("Last call"));
    const headings = [...target.querySelectorAll("h3")].map((node) => node.textContent?.trim());
    const rows = [...target.querySelectorAll("ul[aria-label='Echoes'] > li")].map((node) =>
      node.textContent?.replace(/\s+/gu, " ").trim(),
    );

    expect(headings).toEqual(["Now", "Settled", "Open", "Last call"]);
    expect(rows).toHaveLength(ECHO_LIST.length);
    expect(rows[0]).toContain(`Kept: ${ECHO_FIXTURES.kept.text}`);
    expect(rows[3]).toContain(`Settled: ${ECHO_FIXTURES.decision.text}`);
  });

  it("shows Now instead of the empty copy when memory has nothing yet", async () => {
    const echoes: readonly CallEcho[] = [ECHO_FIXTURES.commitment];
    const source = resolving(EMPTY_CONTEXT);
    const { target } = render({ args: argsFor(["member-1"], { echoes }), source });

    await vi.waitFor(() => expect(source).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(target.textContent).toContain("Now"));
    expect(target.textContent).toContain(ECHO_FIXTURES.commitment.text);
    expect(target.textContent).not.toContain("Nothing to bring in yet.");
  });

  it("reports which kind of echo was opened", async () => {
    const { target } = render({
      args: argsFor(["member-1"], { echoes: [ECHO_FIXTURES.pastCall] }),
      source: resolving(STORY_CONTEXT),
    });

    await vi.waitFor(() => expect(target.textContent).toContain("Now"));
    const row = target.querySelector<HTMLAnchorElement>("ul[aria-label='Echoes'] a");

    row?.addEventListener("click", (event) => event.preventDefault());
    row?.click();

    expect(capture).toHaveBeenCalledWith("call_echo_opened", {
      call_id: "call-1",
      kind: "pastCall",
    });
  });

  it.each<[CallNudgeOutcome, string]>([
    ["sent", "Asked"],
    ["already", "Already asked"],
    ["failed", "Couldn't ask. Try again."],
  ])("asks a missing member to join and reads %s back", async (outcome, label) => {
    const nudge = vi.fn(() => Promise.resolve(outcome));
    const { target } = render({
      args: argsFor(["member-1"], { echoes: [ECHO_FIXTURES.missing], nudge }),
      source: resolving(EMPTY_CONTEXT),
    });

    await vi.waitFor(() => expect(target.textContent).toContain("Ask them to join"));
    const ask = [...target.querySelectorAll("button")].find(
      (button) => button.textContent?.trim() === "Ask them to join",
    );

    ask?.click();

    await vi.waitFor(() => expect(target.textContent).toContain(label));
    expect(nudge).toHaveBeenCalledWith(ECHO_FIXTURES.missing.memberId);
    expect(capture).toHaveBeenCalledWith("call_nudge_requested", { call_id: "call-1" });
  });

  it("offers no ask on an echo without the action", async () => {
    const nudge = vi.fn(() => Promise.resolve<CallNudgeOutcome>("sent"));
    const { target } = render({
      args: argsFor(["member-1"], { echoes: [ECHO_FIXTURES.guest], nudge }),
      source: resolving(EMPTY_CONTEXT),
    });

    await vi.waitFor(() => expect(target.textContent).toContain(ECHO_FIXTURES.guest.text));
    expect(target.textContent).toContain("Guest: ");
    expect(target.textContent).not.toContain("Ask them to join");
  });

  it("leads with what is still open from last time and replaces the empty copy", async () => {
    const source = resolving(EMPTY_CONTEXT);
    const { target } = render({
      args: argsFor(["member-1"], { agenda: STORY_AGENDA.oneCovered }),
      source,
    });

    await vi.waitFor(() => expect(source).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(target.textContent).toContain("Still open"));
    const open = [...target.querySelectorAll("ul[aria-label='Still open from last time'] > li")];
    const covered = [...target.querySelectorAll("ul[aria-label='Covered in this call'] > li")];

    expect(target.querySelector("h3")?.textContent?.trim()).toBe("Still open");
    expect(open).toHaveLength(2);
    expect(covered).toHaveLength(1);
    expect(covered[0]?.textContent).toContain("Per seat, and the total goes in the tooltip.");
    expect(target.textContent).not.toContain("Nothing to bring in yet.");
  });

  it("renders no Still open section without a list", async () => {
    const { target } = render({ args: argsFor(["member-1"]), source: resolving(STORY_CONTEXT) });

    await vi.waitFor(() => expect(target.textContent).toContain("Settled"));
    expect(target.textContent).not.toContain("Still open");
  });

  it("ticks an item, holds it in place for the bloom, then says everything is covered", async () => {
    vi.useFakeTimers();
    const openOnly = { ...STORY_AGENDA.open, items: STORY_AGENDA.open.items.slice(0, 1) };
    const coveredOnly = {
      ...STORY_AGENDA.allCovered,
      items: STORY_AGENDA.allCovered.items.slice(0, 1),
    };
    const { props, target } = render({
      args: argsFor(["member-1"], { agenda: openOnly }),
      enabled: false,
    });

    props.args = argsFor(["member-1"], { agenda: coveredOnly });
    flushSync();

    expect(target.querySelector("[data-blooming]")).not.toBeNull();
    expect(target.textContent).not.toContain("That's everything from last time.");

    await vi.advanceTimersByTimeAsync(1200);
    flushSync();

    expect(target.querySelector("[data-blooming]")).toBeNull();
    expect(target.textContent).toContain("That's everything from last time.");
  });

  it("reports which kind of still open row was opened", () => {
    const { target } = render({
      args: argsFor(["member-1"], { agenda: STORY_AGENDA.open }),
      enabled: false,
    });
    const row = target.querySelector<HTMLAnchorElement>(
      "ul[aria-label='Still open from last time'] > li:nth-child(2) a",
    );

    row?.addEventListener("click", (event) => event.preventDefault());
    row?.click();

    expect(capture).toHaveBeenCalledWith("call_context_clicked", {
      call_id: "call-1",
      kind: "agenda_promise",
    });
  });

  it.each<[DoItStart, string]>([
    ["taken", "Someone's agent is already on it"],
    ["failed", "Couldn't start. Try again."],
  ])("starts a request's run and reads %s back", async (outcome, label) => {
    const doIt = vi.fn((_echo: CallEcho) => Promise.resolve(outcome));
    const { target } = render({
      args: argsFor(["member-1"], { echoes: [ECHO_FIXTURES.request], doIt }),
      enabled: false,
    });
    const button = [...target.querySelectorAll("button")].find(
      (node) => node.textContent?.trim() === "Do it",
    );

    button?.click();

    await vi.waitFor(() => expect(target.textContent).toContain(label));
    expect(doIt).toHaveBeenCalledWith(ECHO_FIXTURES.request);
  });

  it("shows whose agent has a request in place of the pill", () => {
    const { target } = render({
      args: argsFor(["member-1"], {
        echoes: [ECHO_FIXTURES.request],
        doIts: [STORY_DO_ITS.running],
        doIt: () => Promise.resolve<DoItStart>("started"),
      }),
      enabled: false,
    });

    expect(target.textContent).toContain("Grace's agent is on it");
    expect(
      [...target.querySelectorAll("button")].some((node) => node.textContent?.trim() === "Do it"),
    ).toBe(false);
  });

  it("links a finished run from its own status line, never from a button", () => {
    const { target } = render({
      args: argsFor(["member-1"], {
        echoes: [ECHO_FIXTURES.request],
        doIts: [STORY_DO_ITS.done],
        doIt: () => Promise.resolve<DoItStart>("started"),
      }),
      enabled: false,
    });
    const run = target.querySelector<HTMLAnchorElement>("a[href='/agents/conversation-story']");

    expect(run?.textContent).toContain("Grace's agent is done");
    expect(run?.closest("[data-echo-link]")).toBeNull();
    expect(target.querySelectorAll("button")).toHaveLength(0);
  });

  it("holds the pill back with the same hint as the stage when there is no model", () => {
    const doIt = vi.fn((_echo: CallEcho) => Promise.resolve<DoItStart>("started"));
    const { target } = render({
      args: argsFor(["member-1"], { echoes: [ECHO_FIXTURES.request], doIt, doItBlocked: true }),
      enabled: false,
    });
    const button = [...target.querySelectorAll("button")].find(
      (node) => node.textContent?.trim() === "Do it",
    );

    expect(button?.getAttribute("aria-disabled")).toBe("true");
    expect(target.textContent).toContain("Connect a model to use your agent.");

    button?.click();

    expect(doIt).not.toHaveBeenCalled();
  });

  it("says who asked for a request instead of a date", () => {
    const { target } = render({
      args: argsFor(["member-1"], { echoes: [ECHO_FIXTURES.request, ECHO_FIXTURES.decision] }),
      enabled: false,
    });
    const rows = [...target.querySelectorAll("time")];

    expect(target.textContent).toContain("Grace asked");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.parentElement?.textContent).toContain(ECHO_FIXTURES.decision.text);
  });

  it("offers no Do it without the action handler", () => {
    const { target } = render({
      args: argsFor(["member-1"], { echoes: [ECHO_FIXTURES.request] }),
      enabled: false,
    });

    expect(target.textContent).toContain(ECHO_FIXTURES.request.text);
    expect(target.textContent).not.toContain("Do it");
  });
});
