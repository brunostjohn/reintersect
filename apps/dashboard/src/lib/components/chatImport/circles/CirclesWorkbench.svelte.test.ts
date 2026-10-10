import type { MountOptions } from "./workbenchTestHarness";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import CirclesWorkbenchStory from "./CirclesWorkbenchStory.svelte";
import { STORY_FOLDED_CHANNELS, STORY_PROBED_CHANNELS } from "./circlesStoryFixtures";
import { DISCORD_STORY_SOURCE } from "./discordCirclesFixtures";
import {
  CUSTOMERS,
  ENGINEERING,
  menuPicker,
  mountWorkbench,
  nav,
  option,
  rowOf,
  stubRowViewport,
} from "./workbenchTestHarness";

vi.mock("$app/state", () => ({
  page: { url: new URL("https://app.reintersect.com/onboarding/slack?step=circles") },
}));

const mount = (options?: MountOptions) => mountWorkbench(options).draft;

stubRowViewport();

afterEach(cleanup);

describe("CirclesWorkbench", () => {
  it("leads with a summary whose counts open the matching destination", async () => {
    mount({ channels: STORY_FOLDED_CHANNELS });

    expect(screen.getByText(/16 channels\s+become/)).not.toBeNull();
    expect(screen.getByRole("button", { name: "3 circles" })).not.toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "4 channels import full history" }));
    expect(screen.getByRole("heading", { name: /^Full history/ })).not.toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "3 stay in Slack" }));
    expect(screen.getByRole("heading", { name: /^Stays in Slack/ })).not.toBeNull();
  });

  it("opens Worth a look first and lists every destination in the left pane", () => {
    mount({ channels: STORY_FOLDED_CHANNELS });

    expect(
      within(nav())
        .getAllByRole("option")
        .map((entry) => entry.textContent?.trim()),
    ).toEqual([
      expect.stringMatching(/General/),
      expect.stringMatching(/^Worth a look/),
      expect.stringMatching(/Customers/),
      expect.stringMatching(/Engineering/),
      expect.stringMatching(/Design/),
      expect.stringMatching(/^New circle/),
      expect.stringMatching(/^Full history/),
      expect.stringMatching(/^Stays in Slack/),
    ]);
    expect(option(/^Worth a look/).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("heading", { name: /Worth a look/ })).not.toBeNull();
  });

  it("moves through the left pane with the arrow keys and opens with Enter", async () => {
    mount();

    nav().focus();
    await fireEvent.keyDown(nav(), { key: "ArrowDown" });
    await fireEvent.keyDown(nav(), { key: "Enter" });

    expect(option(/Customers/).getAttribute("aria-selected")).toBe("true");
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { level: 2 })),
    );
  });

  it("finds a channel anywhere and says where it is now", async () => {
    mount();

    await fireEvent.input(screen.getByRole("searchbox", { name: "Find a channel" }), {
      target: { value: "launch" },
    });

    expect(screen.getByRole("heading", { name: "1 channel matches “launch”" })).not.toBeNull();
    expect(rowOf("#launch-2023").getByText("Stays in Slack")).not.toBeNull();
    expect(rowOf("#launch-2023").getAllByText("Archived in Slack").length).toBeGreaterThan(0);
    expect(
      rowOf("#launch-2023").getByRole("button", { name: "Bring back #launch-2023" }),
    ).not.toBeNull();
  });

  it("names a Discord category in search only when it differs from the circle", async () => {
    render(CirclesWorkbenchStory, { source: DISCORD_STORY_SOURCE, provider: "discord" });

    const search = screen.getByRole("searchbox", { name: "Find a channel" });

    await fireEvent.input(search, { target: { value: "design" } });

    expect(rowOf("design").getByText("In Design")).not.toBeNull();
    expect(rowOf("design").queryByText("in Design")).toBeNull();

    await fireEvent.input(search, { target: { value: "launch" } });

    expect(rowOf("launch-week").getByText("in Events")).not.toBeNull();
  });

  it("says so plainly when nothing matches", async () => {
    mount();

    await fireEvent.input(screen.getByRole("searchbox", { name: "Find a channel" }), {
      target: { value: "zeppelin" },
    });

    expect(screen.getByRole("heading", { name: "No channel matches “zeppelin”." })).not.toBeNull();
    expect(screen.queryByRole("list", { name: "Find a channel" })).toBeNull();
  });

  it("leaves the selected channels in Slack and offers a single undo", async () => {
    const draft = mount({ initial: { view: ENGINEERING } });

    await fireEvent.click(screen.getByRole("checkbox", { name: "Select #deploys" }));
    await fireEvent.click(screen.getByRole("checkbox", { name: "Select #incidents" }));

    const bar = within(screen.getByRole("toolbar", { name: "Selected channels" }));

    expect(bar.getByText("2 selected")).not.toBeNull();
    await fireEvent.click(bar.getByRole("button", { name: "Leave in Slack" }));

    expect(screen.queryByRole("toolbar", { name: "Selected channels" })).toBeNull();
    expect(draft.overview.summary.stayingByReason.user).toBe(3);
    expect(screen.getByRole("status").textContent).toBe("2 channels stay in Slack.");

    await fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

    expect(draft.overview.summary.stayingByReason.user).toBe(1);
    expect(screen.getByRole("checkbox", { name: "Select #deploys" })).not.toBeNull();
  });

  it("makes a new circle from the selection and opens it", async () => {
    const draft = mount({ initial: { view: ENGINEERING } });

    await fireEvent.click(screen.getByRole("checkbox", { name: "Select #deploys" }));
    await fireEvent.click(screen.getByRole("button", { name: "New circle from these" }));
    await fireEvent.input(screen.getByRole("textbox", { name: "Name the new circle" }), {
      target: { value: "Release" },
    });
    await fireEvent.click(screen.getByRole("button", { name: "Create circle" }));

    expect(draft.overview.createCount).toBe(4);
    expect(option(/Release/).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("textbox", { name: "Circle name" })).toHaveProperty("value", "Release");
  });

  it("moves a channel through the shared row menu and circle picker", async () => {
    const draft = mount({ initial: { view: ENGINEERING } });

    await fireEvent.click(screen.getByRole("button", { name: "Options for #deploys" }));
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Move to…" }));

    const picker = await menuPicker("Move #deploys to…");

    expect(picker.queryOption(/Engineering/)).toBeNull();
    await fireEvent.click(picker.option(/Design/));

    expect(
      draft.overview.channelsIn("cgroupdesign0000000000001").map(({ name }) => name),
    ).toContain("deploys");
    expect(screen.getByRole("status").textContent).toBe("Moved #deploys to Design.");
  });

  it("lets a flagged channel be kept where it is, and drops the entry once none are left", async () => {
    mount({ initial: { view: { kind: "review" } } });

    expect(
      rowOf("#legal").getAllByText("In Customers because it shares 3 of its 3 people").length,
    ).toBeGreaterThan(0);
    await fireEvent.click(rowOf("#legal").getByRole("button", { name: "Looks right" }));

    expect(within(nav()).queryByRole("option", { name: /^Worth a look/ })).toBeNull();
    expect(option(/General/).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("status").textContent).toBe("Kept #legal in Customers.");
  });

  it("brings a channel back from Slack with its evidence on show", async () => {
    const draft = mount({ initial: { view: { kind: "staying" } } });

    expect(
      rowOf("#github-notifications").getAllByText("Messages from GitHub").length,
    ).toBeGreaterThan(0);
    await fireEvent.click(screen.getByRole("button", { name: "Bring back #watercooler" }));

    expect(draft.overview.summary.stayingByReason.user).toBe(0);
    expect(screen.getByRole("status").textContent).toMatch(/^Brought #watercooler back into /);
  });

  it("merges a circle into another and follows it", async () => {
    const draft = mount({ initial: { view: CUSTOMERS } });

    await fireEvent.click(screen.getByRole("button", { name: "Merge into…" }));
    await fireEvent.click(
      within(await screen.findByRole("dialog", { name: "Merge Customers into…" })).getByRole(
        "option",
        { name: /Design/ },
      ),
    );

    expect(draft.overview.createCount).toBe(2);
    expect(option(/Design/).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("status").textContent).toBe("Merged Customers into Design.");
  });

  it("offers the live suggestions without applying them", async () => {
    const draft = mount({ channels: STORY_PROBED_CHANNELS });

    expect(screen.getByText("Found 3 inactive channels while you were reviewing.")).not.toBeNull();
    expect(draft.overview.summary.stayingByReason.inactive).toBe(0);

    await fireEvent.click(screen.getByRole("button", { name: "Leave them in Slack" }));

    expect(draft.overview.summary.stayingByReason.inactive).toBe(3);
    expect(screen.queryByText(/while you were reviewing/)).toBeNull();
  });

  it("is read only once the circles are created", () => {
    mount({ editable: false, initial: { view: ENGINEERING } });

    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Options for/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Merge into…" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Circle name" })).toBeNull();
    expect(within(nav()).queryByRole("option", { name: /^Worth a look/ })).toBeNull();
    expect(screen.getByRole("heading", { name: "Engineering" })).not.toBeNull();
  });
});
