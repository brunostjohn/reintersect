import type { MessageAttachmentView } from "$lib/components/agents/model";
import { attachmentThumbUrl } from "@reintersect/tiptap-svelte";
import { QueryClient } from "@tanstack/svelte-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MessageAttachmentsHost from "$lib/components/agents/messages/MessageAttachments.test.svelte";

const { downloadAttachment } = vi.hoisted(() => ({ downloadAttachment: vi.fn() }));

vi.mock("$lib/effect", async () => {
  const { Context, Effect: MockEffect } = await import("effect");
  interface AgentAttachmentClientStub {
    download: typeof downloadAttachment;
  }
  const AgentAttachmentClient =
    Context.GenericTag<AgentAttachmentClientStub>("AgentAttachmentClient");

  return {
    AgentAttachmentClient,
    eq: {
      mutationOptions: <V>(options: {
        mutationFn: (variables: V) => Effect.Effect<unknown, unknown, AgentAttachmentClientStub>;
      }) => ({
        ...options,
        mutationFn: (variables: V) =>
          MockEffect.runPromise(
            options
              .mutationFn(variables)
              .pipe(
                MockEffect.provideService(AgentAttachmentClient, { download: downloadAttachment }),
              ),
          ),
      }),
    },
  };
});

const imageView = (overrides: Partial<MessageAttachmentView> = {}): MessageAttachmentView => ({
  fileUploadId: "file_1",
  fileName: "photo.png",
  mimeType: "image/png",
  fileSize: 2048,
  downloadable: true,
  ...overrides,
});

const fileView = (overrides: Partial<MessageAttachmentView> = {}): MessageAttachmentView => ({
  fileUploadId: "file_2",
  fileName: "report.pdf",
  mimeType: "application/pdf",
  fileSize: 4 * 1024 * 1024,
  downloadable: true,
  ...overrides,
});

const renderAttachments = (
  views: readonly MessageAttachmentView[],
  onsettled?: (fileUploadId: string) => void,
) => render(MessageAttachmentsHost, { views, queryClient: new QueryClient(), onsettled });

beforeEach(() => {
  downloadAttachment.mockImplementation((id: string) =>
    Effect.succeed({ url: `https://files.example.com/${id}`, fileName: id, mimeType: "" }),
  );
  Object.defineProperty(HTMLImageElement.prototype, "decode", {
    configurable: true,
    value: vi.fn(() => Promise.resolve()),
  });
});

afterEach(() => {
  cleanup();
  downloadAttachment.mockReset();
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
});

describe("MessageAttachments", () => {
  it("keeps images and files in one top-aligned row in view order", () => {
    renderAttachments([imageView(), fileView(), imageView({ fileUploadId: "file_3" })]);

    const row = document.querySelector("div.flex.flex-wrap");
    const labels = [...(row?.children ?? [])].map((child) => child.textContent?.trim() ?? "");

    expect(row?.classList.contains("items-start")).toBe(true);
    expect(row?.children).toHaveLength(3);
    expect(labels[1]).toContain("report.pdf");
  });

  it("names the type and the exact size on a file card", () => {
    renderAttachments([fileView({ fileSize: 192 })]);

    const card = screen.getByRole("button", { name: "Download report.pdf" });

    expect(screen.getByText("PDF · 192 B")).not.toBeNull();
    expect(card.className).toContain("h-16");
    expect(card.className).toContain("w-40");
  });

  it("marks a file card that cannot be downloaded yet", async () => {
    renderAttachments([fileView({ downloadable: false })]);

    const card = screen.getByRole("button", { name: "Download report.pdf" });

    expect(card.getAttribute("aria-disabled")).toBe("true");

    await fireEvent.click(card);

    expect(document.querySelector("a[download]")).toBeNull();
  });

  it("serves the thumbnail rung for a persisted image", () => {
    renderAttachments([imageView()]);

    expect(screen.getByAltText("photo.png").getAttribute("src")).toBe(
      attachmentThumbUrl({ fileUploadId: "file_1", title: "photo.png" }),
    );
  });

  it("uses the composer rail's 64px tile for every image", () => {
    renderAttachments([imageView()]);

    const tile = screen.getByRole("button", { name: "View photo.png" });

    expect(tile.className).toContain("size-16");
    expect(tile.className).not.toContain("h-36");
  });

  it("shows the blob preview before the attachment is downloadable", () => {
    renderAttachments([imageView({ downloadable: false, previewUrl: "blob:local-1" })]);

    expect(screen.getByAltText("photo.png").getAttribute("src")).toBe("blob:local-1");
    expect(screen.queryByRole("button", { name: "Save image photo.png" })).toBeNull();
  });

  it("shimmers inside the same tile box while nothing can be shown yet", () => {
    renderAttachments([imageView({ downloadable: false })]);

    const tile = screen.getByRole("button", { name: "View photo.png" });

    expect(screen.queryByAltText("photo.png")).toBeNull();
    expect(tile.className).toContain("size-16");
    expect(tile.querySelector(".shimmer-block")).not.toBeNull();
  });

  it("settles the pending preview once the content url decodes", async () => {
    const onsettled = vi.fn();

    renderAttachments([imageView({ previewUrl: "blob:local-1" })], onsettled);

    await waitFor(() => expect(onsettled).toHaveBeenCalledWith("file_1"));
  });

  it("falls back to an icon tile when the image cannot load", async () => {
    renderAttachments([imageView()]);

    await fireEvent.error(screen.getByAltText("photo.png"));

    expect(screen.queryByAltText("photo.png")).toBeNull();
    expect(screen.getByRole("img", { name: "photo.png" })).not.toBeNull();
  });

  it("opens the lightbox from an image tile", async () => {
    renderAttachments([imageView()]);

    await fireEvent.click(screen.getByRole("button", { name: "View photo.png" }));

    await waitFor(() => expect(screen.getByRole("dialog")).not.toBeNull());
  });

  it("keeps the active image when attachment wrappers reorder", async () => {
    const first = imageView();
    const second = imageView({ fileUploadId: "file_3", fileName: "second.png" });
    const { rerender } = renderAttachments([first, second]);

    await fireEvent.click(screen.getByRole("button", { name: "View photo.png" }));

    const viewer = await screen.findByRole("dialog", { name: "Image viewer" });

    await waitFor(() => expect(viewer.textContent).toContain("1 / 2"));
    await rerender({ views: [second, first] });
    await waitFor(() => expect(viewer.textContent).toContain("2 / 2"));
  });

  it("saves an image tile as the jpeg rendition", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    renderAttachments([imageView()]);
    await fireEvent.click(screen.getByRole("button", { name: "Save image photo.png" }));

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(downloadAttachment).toHaveBeenCalledWith("file_1", "jpeg");
  });

  it("downloads a file card as the original", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    renderAttachments([fileView()]);
    await fireEvent.click(screen.getByRole("button", { name: "Download report.pdf" }));

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(downloadAttachment).toHaveBeenCalledWith("file_2", undefined);
  });
});
