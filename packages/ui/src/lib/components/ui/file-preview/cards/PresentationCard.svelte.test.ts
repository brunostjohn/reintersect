import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import PresentationCard from "./PresentationCard.svelte";

const { observed } = vi.hoisted(() => ({ observed: vi.fn<(element: HTMLElement) => void>() }));

vi.mock("#lib/components/ui/file-preview/viewport.ts", () => ({
  inViewport: () => (element: HTMLElement) => observed(element),
}));

afterEach(() => {
  cleanup();
  observed.mockReset();
});

describe("PresentationCard", () => {
  it("observes the open button so the preview auto-loads in view", () => {
    render(PresentationCard, {
      file: {
        id: crypto.randomUUID(),
        fileName: "deck.pptx",
        mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        size: 2048,
        urls: { inline: `https://api.test/${crypto.randomUUID()}`, content: "direct" },
      },
      source: "read_only",
      live: true,
    });

    expect(observed).toHaveBeenCalledWith(screen.getByRole("button", { name: "Open deck.pptx" }));
  });
});
