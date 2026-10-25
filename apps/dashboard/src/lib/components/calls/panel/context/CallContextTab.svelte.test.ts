import type { ComponentProps } from "svelte";
import type {
  CallContextTabArgs,
  CallEcho,
  CallLiveItem,
  CallNudgeOutcome,
  DoItStart,
} from "$lib/components/calls/types";
import type { CallContext } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ECHO_FIXTURES, ECHO_LIST } from "$lib/components/calls/echo/echoFixtures";
import { STORY_AGENDA, STORY_DO_ITS } from "$lib/components/calls/stories/liveFixtures";
import CallContextTab from "./CallContextTab.test.svelte";
import {
  EMPTY_CONTEXT,
  STORY_CONTEXT,
  STORY_CONTEXT_BACKGROUND_ONLY,
  STORY_CONTEXT_RELATED_ONLY,
  STORY_CONTEXT_WITHOUT_LAST_CALL,
  STORY_ITEM_DO_ITS,
  STORY_ITEM_LIST,
  STORY_ITEMS,
  STORY_REASSIGN_TARGETS,
  STORY_RELATED,
  STORY_VIEWER_MEMBER_ID,
} from "./contextFixtures";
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

const headings = (target: HTMLElement) =>
  [...target.querySelectorAll("h3")].map((node) => node.textContent?.replace(/\s+/gu, " ").trim());

const buttonNamed = (target: HTMLElement, name: string) =>
  [...target.querySelectorAll("button")].find(
    (node) => (node.getAttribute("aria-label") ?? node.textContent?.trim()) === name,
  );

const openBackground = (target: HTMLElement) => {
  buttonNamed(target, "Background")?.click();
  flushSync();
};

const itemRows = (target: HTMLElement) =>
  [...target.querySelectorAll("ul[aria-label='Caught in this meeting'] > li")].map((node) =>
    node.textContent?.replace(/\s+/gu, " ").trim(),
  );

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

    await vi.waitFor(() => expect(target.textContent).toContain("Background"));
    expect(source).toHaveBeenCalledTimes(2);
  });

  it("explains an empty context", async () => {
    const { target } = render({ args: argsFor(["member-1"]), source: resolving(EMPTY_CONTEXT) });

    await vi.waitFor(() => expect(target.textContent).toContain("Nothing to bring in yet."));
    expect(capture).not.toHaveBeenCalledWith("call_context_shown", expect.anything());
  });

  it("shows each section with content and reports it once", async () => {
    const { target } = render({ args: argsFor(["member-1"]), source: resolving(STORY_CONTEXT) });

    await vi.waitFor(() => expect(target.textContent).toContain("Last meeting"));

    expect(headings(target)).toEqual([
      "Related · R&D grant sign-off",
      "Background",
      "Settled",
      "Open",
      "Last meeting",
    ]);
    expect(target.textContent).toContain("Checklist ships behind a flag");
    expect(target.textContent).toContain("Yours from that meeting");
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
    expect(target.textContent).not.toContain("Last meeting");
  });

  it("shows three settled rows until asked for all of them", async () => {
    const { target } = render({ args: argsFor(["member-1"]), source: resolving(STORY_CONTEXT) });

    await vi.waitFor(() => expect(target.textContent).toContain("Show all 4"));
    openBackground(target);
    const settled = () => target.querySelectorAll('ul[aria-label="What\'s settled"] > li');

    expect(settled()).toHaveLength(3);
    [...target.querySelectorAll("button")]
      .find((node) => node.textContent?.includes("Show all"))
      ?.click();
    flushSync();

    expect(settled()).toHaveLength(4);
    expect(target.textContent).toContain("Show fewer");
  });

  it("lists both people when one fact is about each of them", async () => {
    const fact = { fact: "Ada and Grace own the beta invite list", memoryId: "memory-shared" };
    const context = {
      ...STORY_CONTEXT,
      settled: {
        ...STORY_CONTEXT.settled,
        owners: [
          { ...fact, memberId: "self", name: "Ada Lovelace" },
          { ...fact, memberId: "story-1", name: "Grace Hopper" },
        ],
      },
    };
    const { target } = render({ args: argsFor(["member-1"]), source: resolving(context) });

    await vi.waitFor(() => expect(target.textContent).toContain("Background"));
    openBackground(target);

    expect(target.querySelectorAll("ul[aria-label='People who know'] > li")).toHaveLength(2);
  });

  it("reports which kind of row was opened", async () => {
    const { target } = render({ args: argsFor(["member-1"]), source: resolving(STORY_CONTEXT) });

    await vi.waitFor(() => expect(target.textContent).toContain("Last meeting"));
    openBackground(target);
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

  it("never loads memory when memory extras are off and says there is nothing yet", async () => {
    const source = resolving(STORY_CONTEXT);
    const { target } = render({ args: argsFor(["member-1"]), enabled: false, source });

    await Promise.resolve();
    flushSync();

    expect(source).not.toHaveBeenCalled();
    expect(target.textContent).toContain("Nothing to bring in yet.");
    expect(target.textContent).not.toContain("Background");
    expect(target.querySelector("[role='status']")).toBeNull();
  });

  it("lists the room's echoes first under Related, above memory", async () => {
    const { target } = render({
      args: argsFor(["member-1"], { echoes: ECHO_LIST }),
      source: resolving(STORY_CONTEXT),
    });

    await vi.waitFor(() => expect(target.textContent).toContain("Last meeting"));
    const rows = [...target.querySelectorAll("ul[aria-label='Echoes'] > li")].map((node) =>
      node.textContent?.replace(/\s+/gu, " ").trim(),
    );
    const related = target.querySelector("ul[aria-label='Related threads and memory']");

    expect(headings(target)[0]).toBe("Related · R&D grant sign-off");
    expect(
      target.querySelector("ul[aria-label='Echoes']")?.compareDocumentPosition(related as Node),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(rows).toHaveLength(ECHO_LIST.length);
    expect(rows[0]).toContain(`Kept: ${ECHO_FIXTURES.kept.text}`);
    expect(rows[3]).toContain(`Settled: ${ECHO_FIXTURES.decision.text}`);
  });

  it("shows echoes instead of the empty copy when memory has nothing yet", async () => {
    const echoes: readonly CallEcho[] = [ECHO_FIXTURES.commitment];
    const source = resolving(EMPTY_CONTEXT);
    const { target } = render({ args: argsFor(["member-1"], { echoes }), source });

    await vi.waitFor(() => expect(source).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(target.textContent).toContain("Related"));
    expect(target.textContent).toContain(ECHO_FIXTURES.commitment.text);
    expect(target.textContent).not.toContain("Nothing to bring in yet.");
  });

  it("reports which kind of echo was opened", async () => {
    const { target } = render({
      args: argsFor(["member-1"], { echoes: [ECHO_FIXTURES.pastCall] }),
      source: resolving(STORY_CONTEXT),
    });

    await vi.waitFor(() => expect(target.textContent).toContain("Related"));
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
    const covered = [...target.querySelectorAll("ul[aria-label='Covered in this meeting'] > li")];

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

  it("lists what this call caught first, newest first, leaving dismissed items out", () => {
    const { target } = render({
      args: argsFor(["member-1"], { items: STORY_ITEM_LIST, agenda: STORY_AGENDA.open }),
      enabled: false,
    });
    const rows = itemRows(target);

    expect(headings(target).slice(0, 2)).toEqual(["This meeting", "Still open"]);
    expect(rows).toHaveLength(6);
    expect(rows[0]).toContain(`Agreed · ${STORY_ITEMS.agreement.text}`);
    expect(rows[1]).toContain(`Asked: Anyone · ${STORY_ITEMS.ask.text}`);
    expect(rows[3]).toContain(`Action: Alan Turing · ${STORY_ITEMS.theirs.text}`);
    expect(rows[4]).toContain(`Note for Austin · from Grace Hopper ${STORY_ITEMS.note.text}`);
    expect(rows[4]).not.toContain("Note:");
    expect(rows[4]).toContain("Reaches Austin tomorrow at");
    expect(target.textContent).not.toContain(STORY_ITEMS.dismissed.text);
  });

  it("shows the call clock for each item", () => {
    const { target } = render({
      args: argsFor(["member-1"], { items: [STORY_ITEMS.note] }),
      enabled: false,
    });

    expect(itemRows(target)[0]).toContain("10:12");
  });

  it("offers Do it on asks, ownerless actions and the viewer's own actions only", async () => {
    const doItItem = vi.fn((_item: CallLiveItem) => Promise.resolve<DoItStart>("failed"));
    const { target } = render({
      args: argsFor(["member-1"], {
        items: [STORY_ITEMS.ask, STORY_ITEMS.mine, STORY_ITEMS.theirs, STORY_ITEMS.anyone],
        viewerMemberId: STORY_VIEWER_MEMBER_ID,
        doItItem,
      }),
      enabled: false,
    });
    const rows = [...target.querySelectorAll("ul[aria-label='Caught in this meeting'] > li")];
    const doItIn = (row: Element | undefined) =>
      [...(row?.querySelectorAll("button") ?? [])].find(
        (node) => node.textContent?.trim() === "Do it",
      );

    expect(rows.map((row) => doItIn(row) !== undefined)).toEqual([true, true, false, true]);

    doItIn(rows[0])?.click();

    await vi.waitFor(() => expect(target.textContent).toContain("Couldn't start. Try again."));
    expect(doItItem).toHaveBeenCalledWith(STORY_ITEMS.ask);
  });

  it("shows whose agent has an ask in place of Do it", () => {
    const { target } = render({
      args: argsFor(["member-1"], {
        items: [STORY_ITEMS.ask],
        doIts: [STORY_ITEM_DO_ITS.running],
        doItItem: () => Promise.resolve<DoItStart>("started"),
      }),
      enabled: false,
    });

    expect(target.textContent).toContain("Grace's agent is on it");
    expect(buttonNamed(target, "Do it")).toBeUndefined();
  });

  it("dismisses an item and undoes a note", () => {
    const dismissItem = vi.fn((_itemId: string) => Promise.resolve());
    const { target } = render({
      args: argsFor(["member-1"], {
        items: [STORY_ITEMS.agreement, STORY_ITEMS.note],
        dismissItem,
      }),
      enabled: false,
    });

    buttonNamed(target, "Dismiss")?.click();
    buttonNamed(target, "Undo the note")?.click();

    expect(dismissItem).toHaveBeenNthCalledWith(1, STORY_ITEMS.agreement.id);
    expect(dismissItem).toHaveBeenNthCalledWith(2, STORY_ITEMS.note.id);
  });

  it("offers a new owner only for actions", () => {
    const { target } = render({
      args: argsFor(["member-1"], {
        items: [STORY_ITEMS.theirs, STORY_ITEMS.ask, STORY_ITEMS.agreement],
        reassignTargets: STORY_REASSIGN_TARGETS,
        reassignItem: () => Promise.resolve(),
      }),
      enabled: false,
    });
    const owners = [...target.querySelectorAll("button[aria-label='Change owner']")];

    expect(owners).toHaveLength(1);
    expect(owners[0]?.closest("li")?.textContent).toContain(STORY_ITEMS.theirs.text);
  });

  it("links related threads in a new tab and reports which kind was opened", async () => {
    const { target } = render({
      args: argsFor(["member-1"]),
      source: resolving(STORY_CONTEXT_RELATED_ONLY),
    });

    await vi.waitFor(() => expect(target.textContent).toContain(STORY_RELATED[0]?.title));
    const links = [
      ...target.querySelectorAll<HTMLAnchorElement>(
        "ul[aria-label='Related threads and memory'] a",
      ),
    ];

    expect(links).toHaveLength(STORY_RELATED.length);
    expect(links.every((link) => link.target === "_blank" && link.rel === "noopener")).toBe(true);
    expect(target.textContent).not.toContain("Background");
    expect(target.textContent).not.toContain("Nothing to bring in yet.");

    links[1]?.addEventListener("click", (event) => event.preventDefault());
    links[1]?.click();

    expect(capture).toHaveBeenCalledWith("call_related_opened", {
      call_id: "call-1",
      kind: "commitment",
    });
    expect(capture).not.toHaveBeenCalledWith("call_context_shown", expect.anything());
  });

  it("keeps the last related threads when newer topics find nothing", async () => {
    const source = vi
      .fn<(callId: string) => Promise<CallContext>>()
      .mockResolvedValueOnce(STORY_CONTEXT_RELATED_ONLY)
      .mockResolvedValue({ ...STORY_CONTEXT_BACKGROUND_ONLY, topics: ["churn by plan"] });
    const { props, target } = render({
      args: argsFor(["member-1"], { topicsRevision: 1 }),
      source,
    });

    await vi.waitFor(() => expect(target.textContent).toContain(STORY_RELATED[0]?.title));

    props.args = argsFor(["member-1"], { topicsRevision: 2 });

    await vi.waitFor(() => expect(headings(target)).toContain("Background"));
    expect(source).toHaveBeenCalledTimes(2);
    expect(target.textContent).toContain(STORY_RELATED[0]?.title);
  });

  it("draws a one-line placeholder only while the first lookup with topics runs", async () => {
    const source = vi.fn(() => new Promise<CallContext>(() => undefined));
    const withTopics = render({ args: argsFor(["member-1"], { topicsRevision: 3 }), source });

    await vi.waitFor(() => expect(source).toHaveBeenCalled());
    flushSync();

    expect(withTopics.target.querySelector("[role='status']")?.getAttribute("aria-label")).toBe(
      "Looking for related threads",
    );
    expect(headings(withTopics.target)).toEqual(["Related"]);

    const withoutTopics = render({ args: argsFor(["member-2"]), source });

    await vi.waitFor(() => expect(source).toHaveBeenCalledTimes(2));
    flushSync();

    expect(withoutTopics.target.textContent?.trim()).toBe("");
  });

  it("keeps the background folded until asked", async () => {
    const { target } = render({ args: argsFor(["member-1"]), source: resolving(STORY_CONTEXT) });

    await vi.waitFor(() => expect(target.textContent).toContain("Background"));
    const toggle = buttonNamed(target, "Background");

    const content = () => document.getElementById(toggle?.getAttribute("aria-controls") ?? "");

    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    expect(content()?.inert).toBe(true);

    openBackground(target);

    expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    expect(content()?.inert).toBe(false);
  });

  it("shows items instead of the empty copy when memory has nothing", async () => {
    const source = resolving(EMPTY_CONTEXT);
    const { target } = render({
      args: argsFor(["member-1"], { items: [STORY_ITEMS.agreement] }),
      source,
    });

    await vi.waitFor(() => expect(source).toHaveBeenCalledTimes(1));
    flushSync();

    expect(target.textContent).toContain(STORY_ITEMS.agreement.text);
    expect(target.textContent).not.toContain("Nothing to bring in yet.");
  });

  it("shows an ask once, in This call, never again as a Related echo", () => {
    const askEcho = {
      ...ECHO_FIXTURES.request,
      id: STORY_ITEMS.ask.id,
      text: STORY_ITEMS.ask.text,
    };
    const dismissedEcho = {
      ...ECHO_FIXTURES.request,
      id: STORY_ITEMS.dismissed.id,
      text: STORY_ITEMS.dismissed.text,
    };
    const { target } = render({
      args: argsFor(["member-1"], {
        items: [STORY_ITEMS.ask, STORY_ITEMS.dismissed],
        echoes: [askEcho, dismissedEcho, ECHO_FIXTURES.decision],
      }),
      enabled: false,
    });
    const echoRows = [...target.querySelectorAll("ul[aria-label='Echoes'] > li")];

    expect(itemRows(target)).toHaveLength(1);
    expect(echoRows).toHaveLength(1);
    expect(echoRows[0]?.textContent).toContain(ECHO_FIXTURES.decision.text);
    expect(target.textContent?.split(STORY_ITEMS.ask.text)).toHaveLength(2);
    expect(target.textContent).not.toContain(STORY_ITEMS.dismissed.text);
  });
});
