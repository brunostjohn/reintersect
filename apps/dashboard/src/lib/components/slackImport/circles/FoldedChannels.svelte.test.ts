import type { CircleDraftChannel } from "./types";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import { CirclesDraft } from "./circlesDraft.svelte";
import { STORY_CHANNELS, STORY_FOLDED_CHANNELS, STORY_GROUPS } from "./circlesStoryFixtures";
import FoldedChannels from "./FoldedChannels.svelte";

const disposers: Array<() => void> = [];

const mountDraft = (channels: readonly CircleDraftChannel[]) => {
  const created: { draft?: CirclesDraft } = {};

  disposers.push(
    $effect.root(() => {
      created.draft = new CirclesDraft(() => ({ groups: STORY_GROUPS, channels }));
    }),
  );
  flushSync();

  if (created.draft === undefined) throw new Error("circles draft was not created");
  return created.draft;
};

const openMenu = async (channel: string) => {
  await fireEvent.click(screen.getByRole("button", { name: `Options for ${channel}` }));

  return screen.findByRole("menu");
};

const rowTexts = () =>
  screen.getAllByRole("listitem").map((row) => row.querySelector(".sr-only")?.textContent);

afterEach(() => {
  cleanup();
  for (const dispose of disposers.splice(0)) dispose();
});

describe("FoldedChannels", () => {
  it("renders nothing without folds", () => {
    const { container } = render(FoldedChannels, { draft: mountDraft(STORY_CHANNELS) });

    expect(container.querySelector("section")).toBeNull();
  });

  it("lists each fold with its circle and reason", () => {
    render(FoldedChannels, { draft: mountDraft(STORY_FOLDED_CHANNELS) });

    expect(screen.getByRole("region", { name: "Becomes one conversation" })).not.toBeNull();
    expect(screen.getByText("4 channels")).not.toBeNull();
    expect(rowTexts()).toEqual([
      "#incident-2291-checkout becomes one conversation in Engineering",
      "#sev1-payments-outage becomes one conversation in Engineering",
      "#rfc-new-onboarding becomes one conversation in Design",
      "#launch-2023 becomes one conversation in Customers",
    ]);
    expect(screen.getByText("The March payments outage and its postmortem.")).not.toBeNull();
  });

  it("makes a folded channel its own circle", async () => {
    const draft = mountDraft(STORY_FOLDED_CHANNELS);

    render(FoldedChannels, { draft });

    const menu = await openMenu("#launch-2023");

    await fireEvent.click(within(menu).getByRole("menuitem", { name: "Make it a circle instead" }));

    expect(draft.folds).toHaveLength(3);
    expect(draft.channelsFor("own:cchlaunch2023000000000001").map(({ name }) => name)).toEqual([
      "launch-2023",
    ]);
  });

  it("skips a folded channel", async () => {
    const draft = mountDraft(STORY_FOLDED_CHANNELS);

    render(FoldedChannels, { draft });

    const menu = await openMenu("#rfc-new-onboarding");

    await fireEvent.click(within(menu).getByRole("menuitem", { name: "Skip channel" }));

    expect(draft.skipped.map(({ name }) => name)).toContain("rfc-new-onboarding");
    expect(rowTexts()).toHaveLength(3);
  });

  it("moves a fold to another circle", async () => {
    const draft = mountDraft(STORY_FOLDED_CHANNELS);

    render(FoldedChannels, { draft });

    const menu = await openMenu("#rfc-new-onboarding");

    await fireEvent.click(within(menu).getByRole("menuitem", { name: "Move to…" }));
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Engineering" }));

    expect(draft.confirmation.folds).toContainEqual({
      channelId: "cchrfconboarding000000001",
      groupId: "cgroupengineering00000001",
    });
  });

  it("hides the menu when read only", () => {
    render(FoldedChannels, { draft: mountDraft(STORY_FOLDED_CHANNELS), editable: false });

    expect(screen.queryByRole("button")).toBeNull();
  });
});
