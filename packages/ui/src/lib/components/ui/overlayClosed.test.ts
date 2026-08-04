import { cleanup, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import OverlayClosedTest from "./overlayClosed.test.svelte";

afterEach(cleanup);

describe("Dialog.Content onClosed", () => {
  it("does not fire while the overlay is open", async () => {
    const onClosed = vi.fn();
    render(OverlayClosedTest, { open: true, onClosed });

    expect(await screen.findByTestId("overlay-body")).toBeInstanceOf(HTMLElement);
    expect(onClosed).not.toHaveBeenCalled();
  });

  it("fires once the overlay content has left the DOM", async () => {
    const onClosed = vi.fn();
    const { rerender } = render(OverlayClosedTest, { open: true, onClosed });

    await screen.findByTestId("overlay-body");
    expect(onClosed).not.toHaveBeenCalled();

    await rerender({ open: false, onClosed });

    await waitFor(() => expect(screen.queryByTestId("overlay-body")).toBeNull());
    expect(onClosed).toHaveBeenCalledOnce();
  });
});
