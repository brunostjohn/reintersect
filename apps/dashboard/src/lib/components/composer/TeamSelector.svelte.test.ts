import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TeamSelector from "./TeamSelector.svelte";

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

interface PickerOptions {
  circles?: ReadonlyArray<unknown>;
  selectedCircleId?: string | null;
  chatCirclesHidden?: boolean;
  compact?: boolean;
}

const PRODUCT = { team: { id: "product", name: "Product", slug: "product", emoji: "📦" } };
const LAUNCH = { team: { id: "launch", name: "Launch", slug: "launch", emoji: "🚀" } };

const settle = async () => {
  await tick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await tick();
};

const renderPicker = ({
  circles = [PRODUCT, LAUNCH],
  selectedCircleId = null,
  chatCirclesHidden = false,
  compact = false,
}: PickerOptions = {}) =>
  render(TeamSelector, {
    props: {
      circles: circles as never,
      selectedCircleId,
      chatCirclesHidden,
      compact,
      onSelect: vi.fn(),
    },
  });

const trigger = () => screen.getByRole("button", { name: m.composer_circle_select_label() });

const openPicker = async () => {
  const button = trigger();
  await fireEvent.click(button);
  await settle();

  return button;
};

beforeEach(() => vi.stubGlobal("ResizeObserver", NoopResizeObserver));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TeamSelector", () => {
  it("lists the circles it is given with the current one highlighted", async () => {
    renderPicker({ selectedCircleId: "launch" });
    await openPicker();

    expect(screen.getAllByRole("option", { hidden: true })).toHaveLength(2);
    expect(screen.getByRole("option", { selected: true, hidden: true }).textContent).toContain(
      "Launch",
    );
  });

  it("takes focus into the search when it opens, leaving the trigger without a focus ring", async () => {
    renderPicker();
    const button = await openPicker();

    await vi.waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByPlaceholderText(m.composer_circle_picker_search()),
      ),
    );
    expect(button.dataset.state).toBe("open");
  });

  it("narrows the circles to the search and says when nothing matches", async () => {
    renderPicker();
    await openPicker();

    const search = screen.getByPlaceholderText(m.composer_circle_picker_search());

    await fireEvent.input(search, { target: { value: "lau" } });
    await settle();

    expect(
      screen.getAllByRole("option", { hidden: true }).map((option) => option.textContent),
    ).toEqual([expect.stringContaining("Launch")]);

    await fireEvent.input(search, { target: { value: "zzz" } });
    await settle();

    expect(screen.queryAllByRole("option", { hidden: true })).toHaveLength(0);
    expect(screen.getByText(m.common_feedback_no_matches_for({ query: "zzz" }))).toBeTruthy();
  });

  it("lists fifty circles before a search, keeping the current one, and finds the rest by name", async () => {
    const many = Array.from({ length: 300 }, (_, index) => ({
      team: {
        id: `circle-${index}`,
        name: `Circle ${index}`,
        slug: `circle-${index}`,
        emoji: "💬",
      },
    }));

    renderPicker({ circles: many, selectedCircleId: "circle-250" });
    await openPicker();

    const options = screen.getAllByRole("option", { hidden: true });

    expect(options).toHaveLength(51);
    expect(options.at(-1)?.textContent).toContain("Circle 250");

    await fireEvent.input(screen.getByPlaceholderText(m.composer_circle_picker_search()), {
      target: { value: "circle 299" },
    });
    await settle();

    expect(screen.getAllByRole("option", { hidden: true })).toHaveLength(1);
  });

  it("says chat circles take conversations in the chat when no circle is left to pick", async () => {
    renderPicker({ circles: [], chatCirclesHidden: true });

    expect(trigger().textContent).toContain(m.composer_circle_select_no_conversation_circles());

    await openPicker();

    expect(screen.getByText(m.composer_circle_picker_chat_circles_left_out())).toBeTruthy();
    expect(screen.queryByText(m.composer_circle_picker_empty())).toBeNull();
  });

  it("keeps the plain empty state when no chat circle was left out", async () => {
    renderPicker({ circles: [] });

    expect(trigger().textContent).toContain(m.composer_circle_select_placeholder());

    await openPicker();

    expect(screen.getByText(m.composer_circle_picker_empty())).toBeTruthy();
    expect(screen.queryByText(m.composer_circle_picker_chat_circles_left_out())).toBeNull();
  });

  it("explains the same on a phone", async () => {
    renderPicker({ circles: [], chatCirclesHidden: true, compact: true });
    await openPicker();

    expect(screen.getByText(m.composer_circle_picker_chat_circles_left_out())).toBeTruthy();
  });
});
