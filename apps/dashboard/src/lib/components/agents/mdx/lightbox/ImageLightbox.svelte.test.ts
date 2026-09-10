import { cleanup, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ImageLightbox from "./ImageLightbox.svelte";

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

afterEach(cleanup);

const first = { id: "first", url: "https://images.example/one.png", alt: "First" };
const second = { id: "second", url: "https://images.example/two.png", alt: "Second" };

const mountViewer = (images: readonly (typeof first & { external?: boolean })[]) => {
  const opener = document.createElement("button");
  document.body.append(opener);
  const result = render(ImageLightbox, { images, opener, open: true });
  return { ...result, opener };
};

describe("agent image viewer", () => {
  it("preserves the viewed occurrence when streamed images reorder and unregisters removals", async () => {
    const { rerender, opener } = mountViewer([first, second]);
    const viewer = await screen.findByRole("dialog", { name: "Image viewer" });
    await waitFor(() => expect(viewer.textContent).toContain("1 / 2"));
    expect(await screen.findByText("First", { exact: true })).not.toBeNull();
    await rerender({ images: [second, first] });
    await waitFor(() => expect(viewer.textContent).toContain("2 / 2"));
    await rerender({ images: [first] });
    await waitFor(() => expect(viewer.textContent).toContain("1 / 1"));
    expect(screen.queryByRole("navigation", { name: "Image thumbnails" })).toBeNull();
    opener.remove();
  });

  it("keeps repeated URLs as separate occurrences", async () => {
    const { opener } = mountViewer([first, { ...first, id: "duplicate" }]);
    const viewer = await screen.findByRole("dialog", { name: "Image viewer" });
    expect(viewer.textContent).toContain("1 / 2");
    expect(await screen.findByRole("button", { name: "View image 2: First" })).not.toBeNull();
    opener.remove();
  });

  it("does not offer authenticated attachment URLs as original links", async () => {
    const { opener } = mountViewer([first]);
    await screen.findByRole("dialog", { name: "Image viewer" });
    expect(screen.queryByLabelText("Open original")).toBeNull();
    opener.remove();
  });
});
