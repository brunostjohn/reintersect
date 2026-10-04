import { cleanup, fireEvent, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { STORY_FOLDED_CHANNELS } from "./circlesStoryFixtures";
import {
  CUSTOMERS,
  ENGINEERING,
  menuPicker,
  mountWorkbench,
  nav,
  rowOf,
  stubRowViewport,
} from "./workbenchTestHarness";

vi.mock("$app/state", () => ({
  page: { url: new URL("https://app.reintersect.com/onboarding/slack?step=circles") },
}));

const FLAGGED_CHANNELS = STORY_FOLDED_CHANNELS.map((channel) =>
  channel.name === "sales" ? { ...channel, needsReview: true } : channel,
);

const bulkBar = () => screen.getByRole("toolbar", { name: "Selected channels" });

const checkbox = (channel: string) => screen.getByRole("checkbox", { name: `Select ${channel}` });

const heading = () => screen.getByRole("heading", { level: 2 });

const focused = () => document.activeElement;

const follows = (later: Node, earlier: Node) =>
  earlier.compareDocumentPosition(later) === Node.DOCUMENT_POSITION_FOLLOWING;

const asPhone = () => {
  const matchMedia = vi.mocked(window.matchMedia);
  const desktop = matchMedia.getMockImplementation();

  matchMedia.mockImplementation((media) => ({
    matches: true,
    media,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  onTestFinished(() => {
    if (desktop !== undefined) matchMedia.mockImplementation(desktop);
  });
};

const press = async (button: HTMLElement) => {
  button.focus();
  await fireEvent.click(button);
};

stubRowViewport();

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CirclesWorkbench left pane on a phone", () => {
  it("pins every destination above the circles and keeps arrow order the same", async () => {
    asPhone();
    mountWorkbench({ channels: STORY_FOLDED_CHANNELS });

    const options = within(nav()).getAllByRole("option");

    expect(options.map((entry) => entry.textContent?.trim())).toEqual([
      expect.stringMatching(/General/),
      expect.stringMatching(/^Worth a look/),
      expect.stringMatching(/^Conversations/),
      expect.stringMatching(/^Stays in Slack/),
      expect.stringMatching(/Customers/),
      expect.stringMatching(/Engineering/),
      expect.stringMatching(/Design/),
      expect.stringMatching(/^New circle/),
    ]);

    nav().focus();
    await fireEvent.keyDown(nav(), { key: "Home" });
    await fireEvent.keyDown(nav(), { key: "ArrowDown" });
    await fireEvent.keyDown(nav(), { key: "ArrowDown" });

    expect(nav().getAttribute("aria-activedescendant")).toBe(options[2]?.id);
  });
});

describe("CirclesWorkbench bulk bar keyboard reach", () => {
  it("puts select all and the bar ahead of every row in tab order", async () => {
    mountWorkbench({ initial: { view: ENGINEERING } });

    await fireEvent.click(checkbox("#incidents"));

    const selectAll = screen.getByRole("checkbox", { name: "Select every channel in Engineering" });
    const rows = screen.getByRole("list", { name: "Engineering" });

    expect(follows(bulkBar(), selectAll)).toBe(true);
    expect(follows(rows, bulkBar())).toBe(true);
    expect(follows(selectAll, heading())).toBe(true);
  });

  it("jumps from a row checkbox to the bar on Escape and keeps the selection", async () => {
    const { draft } = mountWorkbench({ initial: { view: ENGINEERING } });

    await fireEvent.keyDown(checkbox("#deploys"), { key: "Escape" });
    expect(screen.queryByRole("toolbar")).toBeNull();

    await fireEvent.click(checkbox("#deploys"));
    await fireEvent.click(checkbox("#incidents"));
    checkbox("#incidents").focus();
    await fireEvent.keyDown(checkbox("#incidents"), { key: "Escape" });

    expect(focused()).toBe(within(bulkBar()).getByRole("button", { name: "Move to…" }));
    expect(draft.selection.size).toBe(2);
  });

  it("announces the bar once, when the selection starts", async () => {
    mountWorkbench({ initial: { view: ENGINEERING } });

    await fireEvent.click(checkbox("#deploys"));
    expect(screen.getByRole("status").textContent).toBe(
      "1 channel selected. Press Escape to reach the actions.",
    );

    await fireEvent.click(checkbox("#incidents"));
    expect(screen.getByRole("status").textContent).toBe(
      "1 channel selected. Press Escape to reach the actions.",
    );

    await fireEvent.click(within(bulkBar()).getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("status").textContent).toBe("");
  });
});

describe("CirclesWorkbench focus after an action", () => {
  it("moves to the next row after Looks right, then to the heading", async () => {
    mountWorkbench({ channels: FLAGGED_CHANNELS, initial: { view: { kind: "review" } } });

    await press(rowOf("#legal").getByRole("button", { name: "Looks right" }));
    await vi.waitFor(() => expect(focused()).toBe(checkbox("#sales")));

    await press(rowOf("#sales").getByRole("button", { name: "Looks right" }));
    await vi.waitFor(() => expect(focused()).toBe(heading()));
    expect(heading().textContent).toContain("General");
  });

  it("moves to the next row after Bring back", async () => {
    mountWorkbench({ initial: { view: { kind: "staying" } } });

    await press(screen.getByRole("button", { name: "Bring back #launch-2023" }));

    await vi.waitFor(() => expect(focused()).toBe(checkbox("#q3-offsite")));
  });

  it("moves to the next row after Leave in Slack from the row menu", async () => {
    mountWorkbench({ initial: { view: ENGINEERING } });

    await press(screen.getByRole("button", { name: "Options for #deploys" }));
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Leave in Slack" }));

    await vi.waitFor(() => expect(focused()).toBe(checkbox("#engineering")));
  });

  it("returns to the row menu button when the menu closes with the row still there", async () => {
    mountWorkbench({ initial: { view: ENGINEERING } });

    const menuButton = screen.getByRole("button", { name: "Options for #deploys" });

    await press(menuButton);
    await fireEvent.keyDown(await screen.findByRole("menu"), { key: "Escape" });

    await vi.waitFor(() => expect(focused()).toBe(menuButton));
  });

  it("moves to the first row after a bulk action takes the bar away", async () => {
    mountWorkbench({ initial: { view: ENGINEERING } });

    await fireEvent.click(checkbox("#incidents"));
    await press(within(bulkBar()).getByRole("button", { name: "Leave in Slack" }));

    await vi.waitFor(() => expect(focused()).toBe(checkbox("#deploys")));
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("moves to the first row after a bulk move through the picker", async () => {
    mountWorkbench({ initial: { view: ENGINEERING } });

    await fireEvent.click(checkbox("#incidents"));
    await press(within(bulkBar()).getByRole("button", { name: "Move to…" }));
    await fireEvent.click(
      within(await screen.findByRole("dialog", { name: "Move #incidents to…" })).getByRole(
        "option",
        { name: /Design/ },
      ),
    );

    await vi.waitFor(() => expect(focused()).toBe(checkbox("#deploys")));
  });

  it("returns to the bar when naming a new circle is cancelled", async () => {
    mountWorkbench({ initial: { view: ENGINEERING } });

    await fireEvent.click(checkbox("#incidents"));
    await press(within(bulkBar()).getByRole("button", { name: "New circle from these" }));
    await press(within(bulkBar()).getByRole("button", { name: "Cancel" }));

    await vi.waitFor(() =>
      expect(focused()).toBe(within(bulkBar()).getByRole("button", { name: "Move to…" })),
    );
  });

  it("moves to the merged circle's heading after a merge", async () => {
    mountWorkbench({ initial: { view: CUSTOMERS } });

    await press(screen.getByRole("button", { name: "Merge into…" }));
    await fireEvent.click(
      within(await screen.findByRole("dialog", { name: "Merge Customers into…" })).getByRole(
        "option",
        { name: /Design/ },
      ),
    );

    await vi.waitFor(() => expect(focused()).toBe(heading()));
    expect(heading().textContent).toContain("Design");
  });

  it("moves to the list of destinations after Back on a phone", async () => {
    mountWorkbench({ initial: { view: ENGINEERING, detailOpen: true } });

    const [back] = screen.getAllByRole("button", { name: "Back" });

    if (back === undefined) throw new Error("the detail has no Back button");
    await press(back);

    await vi.waitFor(() => expect(focused()).toBe(nav()));
  });

  it("moves to the next row when the phone action sheet closes after a move", async () => {
    asPhone();
    mountWorkbench({ initial: { view: ENGINEERING, detailOpen: true } });

    await press(screen.getByRole("button", { name: "Options for #deploys" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Move to…" }));

    const picker = await menuPicker("Move #deploys to…");

    await fireEvent.click(picker.option(/Design/));

    await vi.waitFor(() => expect(focused()).toBe(checkbox("#engineering")));
  });

  it("returns to More options after a reset", async () => {
    const { draft } = mountWorkbench({ initial: { view: ENGINEERING } });

    await fireEvent.click(screen.getByRole("button", { name: "Don't create" }));
    await press(screen.getByRole("button", { name: "More options" }));
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Reset to proposal" }));
    await screen.findByRole("alertdialog", { name: "Reset to the proposal?" });
    await fireEvent.click(screen.getByRole("button", { name: "Reset" }));

    expect(draft.overview.createCount).toBe(3);
    await vi.waitFor(() =>
      expect(focused()).toBe(screen.getByRole("button", { name: "More options" })),
    );
  });
});
