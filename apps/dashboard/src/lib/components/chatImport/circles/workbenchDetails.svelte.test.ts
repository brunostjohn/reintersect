import type { CircleDraftChannel } from "./types";
import { cleanup, fireEvent, screen, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STORY_LARGE_WORKSPACE } from "./circlesLargeFixture";
import {
  STORY_CHANNELS,
  STORY_FOLDED_CHANNELS,
  STORY_PEOPLE_CHANNELS,
  STORY_PROBED_CHANNELS,
} from "./circlesStoryFixtures";
import {
  CUSTOMERS,
  DESIGN,
  ENGINEERING,
  GENERAL,
  mountWorkbench,
  nav,
  option,
  rowOf,
  stubRowViewport,
  toastText,
} from "./workbenchTestHarness";

vi.mock("$app/state", () => ({
  page: { url: new URL("https://app.reintersect.com/onboarding/slack?step=circles") },
}));

const ENGINEERING_REASON =
  "These three channels share most members and talk about the same releases.";

const named = (name: string) => {
  const found = STORY_CHANNELS.find((channel) => channel.name === name);

  if (found === undefined) throw new Error(`no story channel named ${name}`);
  return found;
};

const HAND_FOLDED_CHANNELS: readonly CircleDraftChannel[] = STORY_FOLDED_CHANNELS.map((channel) =>
  channel.name === "deploys" ? { ...channel, proposedReason: ENGINEERING_REASON } : channel,
);

const DATED_CHANNELS: readonly CircleDraftChannel[] = [
  ...STORY_CHANNELS.filter(({ skipReason }) => skipReason !== "botFeed").map((channel) =>
    channel.name === "launch-2023"
      ? { ...channel, newestMessageAt: Date.UTC(2024, 2, 14, 12) }
      : channel,
  ),
  {
    ...named("launch-2023"),
    id: "cchquietproject0000000001",
    name: "quiet-project",
    skipReason: "inactive",
    newestMessageAt: Date.UTC(2024, 5, 9, 12),
  },
  {
    ...named("launch-2023"),
    id: "cchsilentproject000000001",
    name: "silent-project",
    skipReason: "inactive",
    activityCoveredSince: Date.UTC(2024, 0, 1, 12),
  },
];

const summary = () =>
  screen
    .getByRole("button", { name: /stays? in Slack$/ })
    .closest("p")
    ?.textContent?.replace(/\s+/g, " ")
    .trim();

const activeOption = () => {
  const id = nav().getAttribute("aria-activedescendant");

  return id === null ? null : document.getElementById(id);
};

stubRowViewport();

afterEach(cleanup);

describe("CirclesWorkbench summary", () => {
  it("says channels go to General when every circle was merged into it", async () => {
    const { draft } = mountWorkbench({ channels: STORY_FOLDED_CHANNELS });

    for (const { key } of [ENGINEERING, DESIGN, CUSTOMERS]) draft.mergeCircle(key, GENERAL.key);
    await tick();

    expect(summary()).toBe(
      "9 channels go to General and 4 channels import full history 3 stay in Slack",
    );

    await fireEvent.click(screen.getByRole("button", { name: "4 channels import full history" }));
    expect(screen.getByRole("heading", { name: /^Full history/ })).not.toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "3 stay in Slack" }));
    expect(screen.getByRole("heading", { name: /^Stays in Slack/ })).not.toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "9 channels go to General" }));
    expect(screen.getByRole("heading", { name: /General/ })).not.toBeNull();
  });

  it("drops the full history clause when General has none", async () => {
    const { draft } = mountWorkbench();

    for (const { key } of [ENGINEERING, DESIGN, CUSTOMERS]) draft.mergeCircle(key, GENERAL.key);
    await tick();

    expect(summary()).toBe("9 channels go to General 4 stay in Slack");
  });

  it("counts one channel in the singular", async () => {
    const { draft } = mountWorkbench();

    for (const { key } of [ENGINEERING, DESIGN, CUSTOMERS]) draft.setIncluded(key, false);
    await tick();

    expect(summary()).toBe("1 channel goes to General 12 stay in Slack");
  });
});

describe("CirclesWorkbench conversation reasons", () => {
  it("shows the proposal's reason only for channels the proposal folded", async () => {
    const { draft } = mountWorkbench({
      channels: HAND_FOLDED_CHANNELS,
      initial: { view: { kind: "conversations" } },
    });

    draft.foldChannel(named("deploys").id, ENGINEERING.key);
    await tick();

    expect(
      rowOf("#incident-2291-checkout").getAllByText(
        "A two day checkout incident, from the first alert to the fix.",
      ).length,
    ).toBeGreaterThan(0);
    expect(rowOf("#deploys").queryByText(ENGINEERING_REASON)).toBeNull();
    expect(rowOf("#deploys").queryByText(/^Shares |^Named like |^Closest match/)).toBeNull();
    expect(
      rowOf("#rfc-new-onboarding").queryByText(/^Shares |^Named like |^Closest match/),
    ).toBeNull();
  });
});

describe("CirclesWorkbench Stays in Slack evidence", () => {
  it("dates inactive rows once and leaves settled reasons to the group heading", () => {
    mountWorkbench({ channels: DATED_CHANNELS, initial: { view: { kind: "staying" } } });

    const wideAndNarrow = 2;

    expect(rowOf("#quiet-project").getAllByText(/^Last message /)).toHaveLength(wideAndNarrow);
    expect(rowOf("#silent-project").getAllByText(/^No messages since /)).toHaveLength(
      wideAndNarrow,
    );
    expect(rowOf("#silent-project").queryByText(/^Last message /)).toBeNull();

    expect(rowOf("#launch-2023").queryByText("Archived in Slack")).toBeNull();
    expect(rowOf("#launch-2023").getAllByText(/Last message /)).toHaveLength(wideAndNarrow);
    expect(rowOf("#q3-offsite").queryByText("No one active")).toBeNull();
    expect(rowOf("#watercooler").queryByText("Left out by you")).toBeNull();
  });
});

describe("CirclesWorkbench left pane active option", () => {
  it("clamps the active option when the list of destinations shrinks", async () => {
    const { draft } = mountWorkbench();

    nav().focus();
    await fireEvent.keyDown(nav(), { key: "End" });
    expect(activeOption()).toBe(option(/^Stays in Slack/));

    for (const { id } of STORY_CHANNELS.filter(({ groupId }) => groupId === null)) {
      draft.bringBack(id);
    }
    await tick();

    expect(within(nav()).queryByRole("option", { name: /^Stays in Slack/ })).toBeNull();
    expect(activeOption()).toBe(option(/^New circle/));
    expect(option(/^New circle/).getAttribute("data-active")).toBe("true");
  });

  it("never names an option the virtual list has not rendered", async () => {
    mountWorkbench({
      channels: STORY_LARGE_WORKSPACE.channels,
      groups: STORY_LARGE_WORKSPACE.groups,
    });

    const rendered = within(nav()).getAllByRole("option").length;

    expect(rendered).toBeLessThan(STORY_LARGE_WORKSPACE.groups.length);

    nav().focus();
    await fireEvent.keyDown(nav(), { key: "End" });
    await fireEvent.keyDown(nav(), { key: "ArrowUp" });
    await fireEvent.keyDown(nav(), { key: "ArrowUp" });
    await fireEvent.keyDown(nav(), { key: "ArrowUp" });

    expect(nav().querySelector("[data-active=true]")).toBeNull();
    expect(nav().hasAttribute("aria-activedescendant")).toBe(false);

    await fireEvent.keyDown(nav(), { key: "Home" });

    expect(activeOption()).toBe(option(/General/));
  });
});

describe("CirclesWorkbench people channels left out as feeds", () => {
  const FOUND = "People write in 2 channels that were left out as app feeds.";

  it("offers to bring them back as one undoable step", async () => {
    const { draft } = mountWorkbench({
      channels: STORY_PEOPLE_CHANNELS,
      initial: { view: { kind: "staying" } },
    });

    expect(screen.getByText(FOUND)).not.toBeNull();
    expect(rowOf("#ask-engineering").getAllByText("People write here too").length).toBeGreaterThan(
      0,
    );
    expect(rowOf("#ask-engineering").queryByText("Messages from PagerDuty")).toBeNull();
    expect(draft.overview.summary.stayingByReason.botFeed).toBe(3);

    await fireEvent.click(screen.getByRole("button", { name: "Bring them back" }));

    expect(draft.overview.summary.stayingByReason.botFeed).toBe(1);
    expect(screen.queryByText(FOUND)).toBeNull();
    await vi.waitFor(() => expect(toastText()).toBe("Brought 2 channels back."));

    await fireEvent.click(screen.getByRole("button", { name: "Undo" }));

    expect(draft.overview.summary.stayingByReason.botFeed).toBe(3);
    expect(screen.getByText(FOUND)).not.toBeNull();
  });

  it("dismisses the notice without bringing anything back", async () => {
    const { draft } = mountWorkbench({
      channels: STORY_PEOPLE_CHANNELS,
      initial: { view: { kind: "staying" } },
    });
    const notice = screen.getByText(FOUND).closest("[role=status]");

    if (!(notice instanceof HTMLElement)) throw new Error("the people notice is not a status");
    await fireEvent.click(within(notice).getByRole("button", { name: "Dismiss" }));

    expect(screen.queryByText(FOUND)).toBeNull();
    expect(draft.overview.summary.stayingByReason.botFeed).toBe(3);
    expect(draft.dirty).toBe(false);
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { level: 2 })),
    );
  });

  it("keeps it apart from the suggestions to leave channels in Slack", async () => {
    const { draft } = mountWorkbench({
      channels: [...STORY_PROBED_CHANNELS, ...STORY_PEOPLE_CHANNELS.slice(STORY_CHANNELS.length)],
    });

    expect(screen.getByText("Found 3 inactive channels while you were reviewing.")).not.toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Leave them in Slack" }));

    expect(draft.overview.summary.stayingByReason.inactive).toBe(3);
    expect(draft.overview.summary.stayingByReason.botFeed).toBe(3);
    expect(screen.getByText(FOUND)).not.toBeNull();
  });

  it("uses the singular for one channel", () => {
    mountWorkbench({ channels: STORY_PEOPLE_CHANNELS.slice(0, STORY_CHANNELS.length + 1) });

    expect(
      screen.getByText("People write in 1 channel that was left out as an app feed."),
    ).not.toBeNull();
    expect(screen.getByRole("button", { name: "Bring it back" })).not.toBeNull();
  });
});
