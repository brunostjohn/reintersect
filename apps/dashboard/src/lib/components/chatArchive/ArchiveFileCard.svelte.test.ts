import {
  attachmentThumbSrcSet,
  attachmentThumbUrl,
  attachmentViewerUrl,
} from "@reintersect/tiptap-svelte";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ArchiveFileCard from "./ArchiveFileCard.svelte";
import { storyFile } from "./archiveStoryFixtures";

vi.mock("@tanstack/svelte-query", () => ({
  createMutation: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("$lib/effect", () => ({ APIClient: {}, eq: {} }));

const file = storyFile({ status: "uploaded", fileUploadId: "archiveimage" });
const asset = { fileUploadId: "archiveimage", title: file.name };

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ArchiveFileCard images", () => {
  it("renders transformed responsive sources while linking to a full-size variant", () => {
    render(ArchiveFileCard, { file, provider: "slack" });

    const image = screen.getByRole("img", { name: file.name });

    expect(image.getAttribute("src")).toBe(attachmentThumbUrl(asset));
    expect(image.getAttribute("srcset")).toBe(attachmentThumbSrcSet(asset));
    expect(image.getAttribute("sizes")).toBe("768px");
    expect(image.closest("a")?.getAttribute("href")).toBe(attachmentViewerUrl(asset));
  });

  it("falls back to the existing download action when the image fails", async () => {
    render(ArchiveFileCard, { file, provider: "discord" });

    await fireEvent.error(screen.getByRole("img", { name: file.name }));

    expect(screen.queryByRole("img", { name: file.name })).toBeNull();
    expect(screen.getByRole("button", { name: `Download ${file.name}` })).toBeTruthy();
  });

  it("does not request a thumbnail before the file is hosted", () => {
    render(ArchiveFileCard, { file: storyFile(), provider: "slack" });

    expect(screen.queryByRole("img")).toBeNull();
  });
});
