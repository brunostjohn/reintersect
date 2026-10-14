import { cleanup, fireEvent, render, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import { STATUSES } from "./primitiveStoryFixtures";
import StatusChip from "./StatusChip.test.svelte";

const whyCard = () => document.querySelector("[data-status-why]");

const chipButton = (container: HTMLElement) => {
  const button = container.querySelector<HTMLButtonElement>("button[data-status-chip]");
  if (button === null) throw new Error("The status chip did not render its button");

  return button;
};

describe("StatusChip live", () => {
  afterEach(() => cleanup());

  it("renders a focusable chip without the why card while it is not live", () => {
    const { container } = render(StatusChip, { status: STATUSES.agreed, live: false });

    expect(chipButton(container).tabIndex).toBeGreaterThanOrEqual(0);
    expect(whyCard()).toBeNull();
  });

  it("keeps a live chip static until the reader engages it", () => {
    const { container } = render(StatusChip, { status: STATUSES.agreed, live: true });

    expect(chipButton(container).hasAttribute("data-link-preview-trigger")).toBe(false);
    expect(whyCard()).toBeNull();
  });

  it("mounts the why card when a chip that is not live opens", async () => {
    const view = render(StatusChip, { status: STATUSES.agreed, live: false });

    await view.rerender({ status: STATUSES.agreed, live: false, open: true });

    await waitFor(() => expect(whyCard()).not.toBeNull());
  });

  it.each([true, false])("hovering the chip opens the why when live is %s", async (live) => {
    const { container } = render(StatusChip, { status: STATUSES.agreed, live });

    await fireEvent.pointerEnter(chipButton(container), { pointerType: "mouse" });

    await waitFor(() => expect(whyCard()).not.toBeNull(), { timeout: 2000 });
  });
});
