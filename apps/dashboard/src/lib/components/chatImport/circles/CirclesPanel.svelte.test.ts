import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import CirclesPanelStoryHarness from "./CirclesPanelStoryHarness.svelte";
import {
  STORY_CHANNELS,
  STORY_GROUPS,
  STORY_OVER_LIMIT_CHANNELS,
  STORY_OVER_LIMIT_GROUPS,
} from "./circlesStoryFixtures";
import { stubRowViewport } from "./workbenchTestHarness";

vi.mock("$app/state", () => ({
  page: { url: new URL("https://app.reintersect.com/onboarding/slack?step=circles") },
}));

const openCircle = (name: string) =>
  within(screen.getByRole("listbox", { name: "Where your channels go" })).getByRole("option", {
    name: new RegExp(name),
  });

stubRowViewport();

afterEach(cleanup);

describe("CirclesPanel", () => {
  it("offers to create the proposed circles while reviewing", () => {
    render(CirclesPanelStoryHarness, { state: "populated" });

    expect(screen.getByRole("listbox", { name: "Where your channels go" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Create 3 circles" })).toHaveProperty(
      "disabled",
      false,
    );
  });

  it("explains the cap and holds Create while the draft is over it", () => {
    render(CirclesPanelStoryHarness, {
      state: "populated",
      groups: STORY_OVER_LIMIT_GROUPS,
      channels: STORY_OVER_LIMIT_CHANNELS,
    });

    expect(screen.getByRole("button", { name: "Create 206 circles" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(
      screen.getByText(
        "You can create up to 200 circles, including General. Merge or leave out 7 circles to continue.",
      ),
    ).not.toBeNull();
  });

  it("says why Create is held while an included circle has no name", async () => {
    render(CirclesPanelStoryHarness, { state: "populated" });

    await fireEvent.click(openCircle("Engineering"));
    await fireEvent.input(screen.getByRole("textbox", { name: "Circle name" }), {
      target: { value: "  " },
    });

    expect(screen.getByRole("button", { name: "Create 3 circles" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(screen.getByText("Name every circle to continue.")).not.toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Don't create" }));

    expect(screen.queryByText("Name every circle to continue.")).toBeNull();
    expect(screen.getByRole("button", { name: "Create 2 circles" })).toHaveProperty(
      "disabled",
      false,
    );
  });

  it("asks before opening a private channel in General to everyone", async () => {
    const generalId = STORY_GROUPS[0]?.id ?? null;

    render(CirclesPanelStoryHarness, {
      state: "populated",
      channels: STORY_CHANNELS.map((channel) =>
        channel.name === "legal" ? { ...channel, groupId: generalId } : channel,
      ),
    });

    await fireEvent.click(screen.getByRole("button", { name: /^Create \d circles$/ }));

    const dialog = within(screen.getByRole("alertdialog"));

    expect(
      dialog.getByRole("heading", { name: "Open these channels to everyone?" }),
    ).not.toBeNull();
    expect(dialog.getByText("#legal")).not.toBeNull();

    await fireEvent.click(dialog.getByRole("button", { name: "Go back" }));
    await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("takes the undo toast down when Create is pressed", async () => {
    render(CirclesPanelStoryHarness, { state: "populated" });

    await fireEvent.click(openCircle("Engineering"));
    await fireEvent.click(screen.getByRole("button", { name: "Don't create" }));
    expect(await screen.findByRole("button", { name: "Undo" })).not.toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Create 2 circles" }));

    await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Undo" })).toBeNull());
  });

  it("leaves room under the footer for the phone bulk bar while channels are selected", async () => {
    render(CirclesPanelStoryHarness, { state: "populated" });

    expect(screen.queryByTestId("slack-import-bulk-bar-clearance")).toBeNull();

    await fireEvent.click(openCircle("Engineering"));
    await fireEvent.click(screen.getByRole("checkbox", { name: "Select #deploys" }));

    const clearance = screen.getByTestId("slack-import-bulk-bar-clearance");
    const controls = [
      screen.getByRole("button", { name: "Create 3 circles" }),
      ...screen.getAllByRole("button", { name: "Back" }),
      screen.getByRole("toolbar", { name: "Selected channels" }),
    ];

    for (const control of controls) {
      expect(control.compareDocumentPosition(clearance)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
  });

  it("asks to reconnect Slack when the search permission is missing", () => {
    render(CirclesPanelStoryHarness, { state: "reconnect" });

    expect(
      screen.getByText(
        "Reintersect needs one more Slack permission to see which channels are still active.",
      ),
    ).not.toBeNull();
    expect(screen.getByRole("button", { name: "Reconnect Slack" })).not.toBeNull();
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("keeps the workbench read only once the circles are created", () => {
    render(CirclesPanelStoryHarness, { state: "reviewing" });

    expect(screen.getByRole("listbox", { name: "Where your channels go" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Continue" })).not.toBeNull();
    expect(screen.queryByRole("button", { name: /^Create/ })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("shows progress instead of the workbench while circles are being created", () => {
    render(CirclesPanelStoryHarness, { state: "reviewing", circlesStatus: "running" });

    expect(screen.getByText("Creating your circles…")).not.toBeNull();
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("offers another try when creating the circles failed", () => {
    render(CirclesPanelStoryHarness, { state: "reviewing", circlesStatus: "failed" });

    expect(screen.getByRole("alert").textContent).toContain("Couldn't create your circles.");
    expect(screen.getByRole("button", { name: "Try again" })).not.toBeNull();
  });
});
