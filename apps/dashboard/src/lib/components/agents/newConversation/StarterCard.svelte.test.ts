import type { DealtStarter } from "./engine";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import StarterCard from "./StarterCard.svelte";

const STARTER: DealtStarter = {
  key: "discuss.unanswered",
  title: "Catch up",
  category: "discuss",
  text: "Find posts in my circles with unanswered questions",
  position: 0,
};

const renderCard = () => {
  const onPick = vi.fn();
  const onDismiss = vi.fn();

  render(StarterCard, { props: { starter: STARTER, onPick, onDismiss } });

  return { onDismiss, onPick };
};

const dismissButton = () => screen.getByRole("button", { name: "Don't suggest this" });

afterEach(cleanup);

describe("StarterCard", () => {
  it("keeps the dismiss button visible where hover does not exist", () => {
    renderCard();

    expect(dismissButton().className).toContain("[@media(hover:none)]:opacity-100");
  });

  it("reports the starter once when dismiss is clicked", async () => {
    const { onDismiss, onPick } = renderCard();

    await fireEvent.click(dismissButton());

    expect(onDismiss).toHaveBeenCalledExactlyOnceWith(STARTER);
    expect(onPick).not.toHaveBeenCalled();
  });
});
