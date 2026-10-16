import type { ComposerAttachment } from "$lib/components/agents/composer/composerAttachments.svelte";
import type { ReviewComment } from "$lib/components/agents/panel/review";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AttachmentRail from "$lib/components/agents/composer/AttachmentRail.svelte";

const attachment = (overrides: Partial<ComposerAttachment> = {}): ComposerAttachment => ({
  localId: "local-1",
  conversationId: "conversation-1",
  userMessageId: "message-1",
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
  putBack: vi.fn(),
  release: vi.fn(),
  userMessageId: "message-1",
  items,
  hasAttachments: items.length > 0,
  isReady: items.every((item) => item.status === "uploaded"),
});

const reviewComment = (overrides: Partial<ReviewComment> = {}): ReviewComment => ({
  id: "comment-1",
  conversationId: "conversation-1",
  path: "apps/api/src/handler.ts",
  side: "additions",
  startLine: 10,
  endLine: 12,
  excerpt: [],
  body: "Read the retry count from config.",
  ...overrides,
});

beforeEach(cleanup);

describe("AttachmentRail", () => {
  it("shows queued review comments beside files and lets them be opened or removed", async () => {
    const onOpenReviewComment = vi.fn();
    const onRemoveReviewComment = vi.fn();

    render(AttachmentRail, {
      props: {
        attachments: createAttachments([]),
        reviewComments: [reviewComment()],
        onOpenReviewComment,
        onRemoveReviewComment,
      },
    });

    const tile = screen.getByRole("button", {
      name: "Review comment on apps/api/src/handler.ts line R10–R12: Read the retry count from config.",
    });

    expect(screen.getByLabelText("Attachments")).toBeTruthy();
    expect(tile.textContent).toContain("handler.ts");
    expect(tile.textContent).toContain(":R10–R12");

    await fireEvent.click(tile);
    await fireEvent.click(
      screen.getByRole("button", { name: "Remove the review comment on handler.ts:R10–R12" }),
    );

    expect(onOpenReviewComment).toHaveBeenCalledWith("comment-1");
    expect(onRemoveReviewComment).toHaveBeenCalledWith("comment-1");
  });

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
    expect(rail.className).toContain("overscroll-none");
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
