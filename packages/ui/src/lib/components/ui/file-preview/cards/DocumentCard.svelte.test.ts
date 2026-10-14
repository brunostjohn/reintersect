import type { ComponentProps } from "svelte";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import DocumentCard from "./DocumentCard.svelte";

const snapshot = createRawSnippet(() => ({
  render: () =>
    '<img alt="" data-testid="snapshot" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">',
}));

const renderCard = (overrides: Partial<ComponentProps<typeof DocumentCard>> = {}) => {
  const onopen = vi.fn();
  const onpreview = vi.fn();
  render(DocumentCard, {
    fileName: "Quarterly report.pdf",
    kindLabel: "PDF",
    size: 2048,
    pageCount: 3,
    state: "ready",
    interactive: true,
    snapshot,
    onopen,
    onpreview,
    ...overrides,
  });

  return {
    onopen,
    onpreview,
    open: screen.getByRole("button", { name: "Open Quarterly report.pdf" }),
  };
};

afterEach(cleanup);

describe("DocumentCard", () => {
  it("shows the name, kind, size and page count", () => {
    renderCard();

    expect(screen.getByText("Quarterly report.pdf")).toBeTruthy();
    expect(screen.getByText("PDF · 2 KB · 3 pages")).toBeTruthy();
    expect(screen.getByTestId("snapshot")).toBeTruthy();
  });

  it("opens when interactive and ready", async () => {
    const { onopen, open } = renderCard();

    expect(open.hasAttribute("disabled")).toBe(false);
    await fireEvent.click(open);
    expect(onopen).toHaveBeenCalledOnce();
  });

  it.each([
    { interactive: false, state: "ready" as const },
    { interactive: true, state: "loading" as const },
    { interactive: true, state: "idle" as const },
    { interactive: true, state: "failed" as const },
  ])("disables opening when interactive=$interactive and state=$state", async (props) => {
    const { onopen, open } = renderCard(props);

    expect(open.hasAttribute("disabled")).toBe(true);
    await fireEvent.click(open);
    expect(onopen).not.toHaveBeenCalled();
  });

  it("shows a spinner while loading", () => {
    renderCard({ state: "loading" });

    expect(screen.getByRole("status", { name: "Loading preview" })).toBeTruthy();
  });

  it("offers a preview button when the file is too large", async () => {
    const { onpreview } = renderCard({ state: "too-large" });

    await fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(onpreview).toHaveBeenCalledOnce();
  });

  it("explains a failed preview", () => {
    renderCard({ state: "failed", pageCount: undefined });

    expect(screen.getByText("Preview unavailable")).toBeTruthy();
    expect(screen.getByText("PDF · 2 KB")).toBeTruthy();
  });

  it.each([
    { sizing: "fill" as const, state: "ready" as const, boxed: true },
    { sizing: "content" as const, state: "loading" as const, boxed: true },
    { sizing: "content" as const, state: "ready" as const, boxed: false },
  ])("keeps the 3:2 box for sizing=$sizing in state=$state: $boxed", ({ boxed, ...props }) => {
    const { open } = renderCard(props);

    expect(open.parentElement?.classList.contains("aspect-[3/2]")).toBe(boxed);
  });
});

describe("DocumentCard tile variant", () => {
  it("draws a 64px tile with the snapshot as its thumbnail and a compact meta line", () => {
    renderCard({ variant: "tile" });

    const tile = screen.getByText("Quarterly report.pdf").closest(".group\\/file-tile");

    expect(tile?.className).toContain("h-16");
    expect(screen.getByText("2 KB · 3 pages")).toBeTruthy();
    expect(screen.getByTestId("snapshot")).toBeTruthy();
  });

  it("opens when ready and asks for the preview when the file is too large", async () => {
    const ready = renderCard({ variant: "tile" });

    await fireEvent.click(ready.open);
    expect(ready.onopen).toHaveBeenCalledTimes(1);
    cleanup();

    const large = renderCard({ variant: "tile", state: "too-large" });

    await fireEvent.click(large.open);
    expect(large.onopen).not.toHaveBeenCalled();
    expect(large.onpreview).toHaveBeenCalledTimes(1);
  });

  it("disables the tile while the preview loads", () => {
    const { open } = renderCard({ variant: "tile", state: "loading" });

    expect(open.hasAttribute("disabled")).toBe(true);
  });
});

describe("DocumentCard preview variant", () => {
  it("draws a fixed card with the snapshot above the name, type tag and size", () => {
    renderCard({ variant: "preview" });

    const card = screen.getByText("Quarterly report.pdf").closest("[data-file-card]");

    expect(card?.className).toContain("w-40");
    expect(card?.querySelector("[data-file-card-preview] [data-testid='snapshot']")).toBeTruthy();
    expect(screen.getByText("2 KB")).toBeTruthy();
  });

  it("opens when ready and asks for the preview when the file is too large", async () => {
    const ready = renderCard({ variant: "preview" });

    await fireEvent.click(ready.open);
    expect(ready.onopen).toHaveBeenCalledTimes(1);
    cleanup();

    const large = renderCard({ variant: "preview", state: "too-large" });

    await fireEvent.click(large.open);
    expect(large.onopen).not.toHaveBeenCalled();
    expect(large.onpreview).toHaveBeenCalledTimes(1);
  });

  it("disables the card while loading and explains a failed preview", () => {
    const loading = renderCard({ variant: "preview", state: "loading" });

    expect(loading.open.hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("status", { name: "Loading preview" })).toBeTruthy();
    cleanup();

    renderCard({ variant: "preview", state: "failed" });

    expect(screen.getByText("Preview unavailable")).toBeTruthy();
  });
});
