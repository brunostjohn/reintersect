import type { ComposerAttachment } from "$lib/components/agents/composer/composerAttachments.svelte";
import { cleanup, render, screen, waitFor } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AttachmentRail from "$lib/components/agents/composer/AttachmentRail.svelte";

const attachment = (overrides: Partial<ComposerAttachment> = {}): ComposerAttachment => ({
  localId: "local-1",
  conversationId: "conversation-1",
  fileName: "notes.md",
  mimeType: "text/markdown",
  fileSize: 2048,
  source: "picker",
  status: "uploaded",
  progress: 100,
  ...overrides,
});

const createAttachments = (items: ComposerAttachment[]) => ({
  add: vi.fn(),
  remove: vi.fn(() => Promise.resolve()),
  retry: vi.fn(),
  take: vi.fn(),
  finalize: vi.fn(() => Promise.resolve<string[]>([])),
  putBack: vi.fn(),
  release: vi.fn(),
  userMessageId: "message-1",
  items,
  hasAttachments: items.length > 0,
  isReady: items.every((item) => item.status === "uploaded"),
});

beforeEach(cleanup);

describe("AttachmentRail", () => {
  it("renders nothing until something is attached or dragged in", () => {
    render(AttachmentRail, { props: { attachments: createAttachments([]) } });

    expect(screen.queryByLabelText("Attachments")).toBeNull();
    expect(screen.queryByText("Drop to attach")).toBeNull();
  });

  it("invites a drop while files hover over the composer", () => {
    render(AttachmentRail, { props: { attachments: createAttachments([]), dropActive: true } });

    expect(screen.getByText("Drop to attach")).toBeTruthy();
  });

  it("names an image tile after its file for both sighted and assistive readers", () => {
    const items = [
      attachment({ fileName: "shot.png", mimeType: "image/png", previewUrl: "blob:1" }),
    ];

    render(AttachmentRail, { props: { attachments: createAttachments(items) } });

    const image = screen.getByAltText("shot.png");
    expect(image.getAttribute("title")).toBe("shot.png");
    expect(screen.getByRole("button", { name: "Remove shot.png" })).toBeTruthy();
  });

  it("reads the chip type from the extension and falls back to the mime subtype", () => {
    const items = [
      attachment({ localId: "a", fileName: "notes.md", mimeType: "text/markdown" }),
      attachment({ localId: "b", fileName: "Dockerfile", mimeType: "application/x-yaml" }),
    ];

    render(AttachmentRail, { props: { attachments: createAttachments(items) } });

    expect(screen.getByText(/^MD ·/)).toBeTruthy();
    expect(screen.getByText(/^X-YAML ·/)).toBeTruthy();
  });

  it("offers a retry only while the original file is still in hand", () => {
    const file = new File(["x"], "notes.md", { type: "text/markdown" });
    const items = [
      attachment({ localId: "a", fileName: "kept.md", status: "failed", file }),
      attachment({ localId: "b", fileName: "restored.md", status: "failed" }),
    ];

    render(AttachmentRail, { props: { attachments: createAttachments(items) } });

    expect(screen.getByRole("button", { name: "Retry uploading kept.md" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry uploading restored.md" })).toBeNull();
    expect(screen.getAllByText("Upload failed")).toHaveLength(2);
    expect(screen.getByTitle("kept.md. Upload failed. Retry or remove it.")).toBeTruthy();
  });

  it("asks for removal when a failed upload has no file left to retry", () => {
    const items = [attachment({ status: "failed" })];

    render(AttachmentRail, { props: { attachments: createAttachments(items) } });

    expect(screen.getByTitle("notes.md. Upload didn't finish. Remove it.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry uploading notes.md" })).toBeNull();
  });

  it("keeps a crowded rail scrollable instead of letting it push the composer", () => {
    render(AttachmentRail, { props: { attachments: createAttachments([attachment()]) } });

    const rail = screen.getByLabelText("Attachments");
    expect(rail.className).toContain("max-h-40");
    expect(rail.className).toContain("overflow-y-auto");
  });

  it("removes a file chip straight away", async () => {
    const attachments = createAttachments([attachment({ localId: "chip" })]);

    render(AttachmentRail, { props: { attachments } });
    screen.getByRole("button", { name: "Remove notes.md" }).click();

    await waitFor(() => expect(attachments.remove).toHaveBeenCalledWith("chip"));
  });

  it("removes an image tile once its dissolve has run", async () => {
    const attachments = createAttachments([
      attachment({
        localId: "tile",
        fileName: "shot.png",
        mimeType: "image/png",
        previewUrl: "blob:1",
      }),
    ]);

    render(AttachmentRail, { props: { attachments } });
    screen.getByRole("button", { name: "Remove shot.png" }).click();

    await waitFor(() => expect(attachments.remove).toHaveBeenCalledWith("tile"));
  });
});
