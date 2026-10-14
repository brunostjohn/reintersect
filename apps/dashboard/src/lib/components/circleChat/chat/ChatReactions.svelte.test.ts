import type { ReactionGroup } from "$lib/components/reactions/reactionActors";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChatReactionsHarness from "./ChatReactionsHarness.test.svelte";

type Children = (anchor: unknown) => void;

vi.mock("./chatInteraction.svelte", () => ({
  useChatInteraction: () => ({
    surface: { reactionTeamId: "team-launch", useWritable: () => ({ current: true }) },
  }),
}));

vi.mock("$lib/components/reactions/ReactionGroupScope.svelte", () => ({
  default: (anchor: unknown, props: { children?: Children }) => props.children?.(anchor),
}));

vi.mock("$lib/components/reactions/ReactionChip.svelte", () => ({
  default: () => undefined,
}));

vi.mock("$lib/components/teams/postView/ReactionPicker.svelte", async () => ({
  default: (await import("./ReactionPickerFixture.test.svelte")).default,
}));

const GROUPS: ReadonlyArray<ReactionGroup> = [{ emoji: "👍", actors: [] }];

const standIn = () => document.querySelector<HTMLElement>('[data-reaction-add="static"]');

const pickerButton = () => document.querySelector<HTMLElement>('[data-reaction-add="interactive"]');

const pointer = (type: string, pointerType: string) =>
  Object.assign(new Event(type, { bubbles: false }), { pointerType });

const mount = (live: boolean) => {
  const { rerender } = render(ChatReactionsHarness, { groups: GROUPS, live });
  flushSync();

  return { settle: () => rerender({ groups: GROUPS, live: true }) };
};

afterEach(cleanup);

describe("ChatReactions add button", () => {
  it("paints only the bare icon while the row is still static", () => {
    mount(false);

    expect(standIn()?.querySelector("svg.lucide-smile-plus")).not.toBeNull();
    expect(pickerButton()).toBeNull();
  });

  it("matches the interactive button's box so nothing shifts when it goes live", () => {
    mount(false);
    const staticClass = standIn()?.className;

    standIn()?.dispatchEvent(pointer("pointerenter", "mouse"));
    flushSync();

    expect(standIn()).toBeNull();
    expect(pickerButton()?.className).toBe(staticClass);
  });

  it("keeps the stand-in after the row goes live until the button is hovered", async () => {
    const row = mount(false);

    await row.settle();

    expect(pickerButton()).toBeNull();
    expect(standIn()).not.toBeNull();

    standIn()?.dispatchEvent(pointer("pointerenter", "mouse"));
    flushSync();

    expect(pickerButton()).not.toBeNull();
  });

  it("goes live when a mouse hovers it, before the row does", () => {
    mount(false);

    standIn()?.dispatchEvent(pointer("pointerenter", "mouse"));
    flushSync();

    expect(standIn()).toBeNull();
    expect(pickerButton()).not.toBeNull();
  });

  it("stays static under a touch so the tap is not swallowed", () => {
    mount(false);

    standIn()?.dispatchEvent(pointer("pointerenter", "touch"));
    flushSync();

    expect(standIn()).not.toBeNull();
  });

  it("hands keyboard focus to the live button", () => {
    mount(false);

    standIn()?.focus();
    flushSync();

    expect(pickerButton()).not.toBeNull();
    expect(document.activeElement).toBe(pickerButton());
  });

  it("opens the picker when the static button is clicked", async () => {
    mount(false);

    const button = standIn();
    if (button === null) throw new Error("No static add-reaction button");

    await fireEvent.pointerDown(button);
    await fireEvent.click(button);
    flushSync();

    expect(pickerButton()).not.toBeNull();
    expect(screen.queryByTestId("reaction-picker-open")).not.toBeNull();
  });
});
