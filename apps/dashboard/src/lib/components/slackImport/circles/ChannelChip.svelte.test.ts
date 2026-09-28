import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import ChannelChip from "./ChannelChip.svelte";
import { CirclesDraft } from "./circlesDraft.svelte";
import { STORY_CHANNELS, STORY_GROUPS } from "./circlesStoryFixtures";

const disposers: Array<() => void> = [];

const mountDraft = () => {
  const created: { draft?: CirclesDraft } = {};

  disposers.push(
    $effect.root(() => {
      created.draft = new CirclesDraft(() => ({ groups: STORY_GROUPS, channels: STORY_CHANNELS }));
    }),
  );
  flushSync();

  if (created.draft === undefined) throw new Error("circles draft was not created");
  return created.draft;
};

const channelNamed = (name: string) => {
  const channel = STORY_CHANNELS.find((candidate) => candidate.name === name);

  if (channel === undefined) throw new Error(`missing channel ${name}`);
  return channel;
};

const menuItems = async (label: string) => {
  await fireEvent.click(screen.getByRole("button", { name: label }));

  const menu = await screen.findByRole("menu");

  return within(menu).getAllByRole("menuitem");
};

afterEach(() => {
  cleanup();
  for (const dispose of disposers.splice(0)) dispose();
});

describe("ChannelChip", () => {
  it("folds a channel into one conversation in its circle", async () => {
    const draft = mountDraft();

    render(ChannelChip, { draft, channel: channelNamed("deploys") });

    const items = await menuItems("Options for #deploys");
    const fold = items.find((item) => item.textContent?.trim() === "Turn into one conversation");

    if (fold === undefined) throw new Error("missing fold item");
    await fireEvent.click(fold);

    expect(draft.folds.map(({ channel, group }) => [channel.name, group.name])).toEqual([
      ["deploys", "Engineering"],
    ]);
  });

  it("never offers the fold for General or a circle's last channel", async () => {
    const draft = mountDraft();

    draft.removeChannel(channelNamed("design-crit").id);
    render(ChannelChip, { draft, channel: channelNamed("design") });

    const designItems = await menuItems("Options for #design");

    expect(designItems.map((item) => item.textContent?.trim())).toEqual([
      "Move to…",
      "Skip channel",
    ]);
    cleanup();

    render(ChannelChip, { draft, channel: channelNamed("general") });

    const generalItems = await menuItems("Options for #general");

    expect(generalItems.map((item) => item.textContent?.trim())).toEqual([
      "Move to…",
      "Skip channel",
    ]);
  });
});
