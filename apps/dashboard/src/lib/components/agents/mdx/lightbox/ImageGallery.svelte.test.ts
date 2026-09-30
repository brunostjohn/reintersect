import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Harness from "./ImageGalleryHarness.test.svelte";

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

afterEach(cleanup);

const first = {
  id: "first",
  src: "https://images.example/one.png",
  alt: "First",
  width: 0,
  height: 0,
};
const second = {
  id: "second",
  src: "https://images.example/two.png",
  alt: "Second",
  width: 0,
  height: 0,
};

const mountViewer = async (images: readonly (typeof first & { external?: boolean })[]) => {
  const result = render(Harness, { images });
  const opener = await screen.findByRole("button", { name: `Open ${images[0].id}` });
  await fireEvent.click(opener);
  return { ...result, opener };
};

describe("agent image viewer", () => {
  it("restores focus after the caller clears the open request", async () => {
    const { opener } = await mountViewer([first]);

    await screen.findByRole("dialog", { name: "Image viewer" });
    await fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), { timeout: 3000 });
    expect(document.activeElement).toBe(opener);
  });

  it("preserves the viewed occurrence when streamed images reorder and unregisters removals", async () => {
    const { rerender } = await mountViewer([first, second]);
    const viewer = await screen.findByRole("dialog", { name: "Image viewer" });
    await waitFor(() => expect(viewer.textContent).toContain("1 / 2"));
    expect(await screen.findByText("First", { exact: true })).not.toBeNull();
    await rerender({ images: [second, first] });
    await waitFor(() => expect(viewer.textContent).toContain("2 / 2"));
    await rerender({ images: [first] });
    await waitFor(() => expect(viewer.textContent).toContain("1 / 1"));
    expect(screen.queryByRole("navigation", { name: "Image thumbnails" })).toBeNull();
  });

  it("keeps repeated URLs as separate occurrences", async () => {
    await mountViewer([first, { ...first, id: "duplicate" }]);
    const viewer = await screen.findByRole("dialog", { name: "Image viewer" });
    expect(viewer.textContent).toContain("1 / 2");
    expect(await screen.findByRole("button", { name: "View image 2: First" })).not.toBeNull();
  });

  it("does not offer authenticated attachment URLs as original links", async () => {
    await mountViewer([first]);
    await screen.findByRole("dialog", { name: "Image viewer" });
    expect(screen.queryByLabelText("Open original")).toBeNull();
  });
});
