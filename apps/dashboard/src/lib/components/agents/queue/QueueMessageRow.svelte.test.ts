import type { QueuedMessageItem } from "$lib/components/agents/hooks";
import { attachmentThumbUrl } from "@reintersect/tiptap-svelte";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import QueueMessageRow from "./QueueMessageRow.svelte";

vi.mock("$lib/components/authGuard/context", () => ({
  AUTH_CTX_KEY: "authContext",
  useAuthContext: () => ({ memberId: "member-1" }),
}));

interface AttachmentRow {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
}

interface AttachmentPreview {
  readonly fileUploadId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly previewUrl?: string;
}

const synchronized = vi.hoisted(() => ({
  rows: undefined as readonly AttachmentRow[] | undefined,
}));

const pending = vi.hoisted(() => ({ previews: [] as readonly AttachmentPreview[] }));

vi.mock("$lib/components/agents/model", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/components/agents/model")>()),
  pendingAttachmentPreviews: { read: () => pending.previews },
}));

vi.mock("@reintersect/zero", () => ({
  queries: {
    ai: {
      queuedMessageAttachments: (args: { conversationId: string }) => ({
        name: "ai.queuedMessageAttachments",
        args,
      }),
    },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => unknown) => ({
    get current() {
      return query() === undefined ? undefined : synchronized.rows;
    },
  }),
}));

class ObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("ResizeObserver", ObserverStub);

const CONTENT_ID = "queued-queued-1-content";
const LINE_HEIGHT_PX = 20;
const metrics = { scrollHeight: LINE_HEIGHT_PX };

Object.defineProperty(HTMLElement.prototype, "clientHeight", {
  configurable: true,
  get: () => LINE_HEIGHT_PX,
});

Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
  configurable: true,
  get: () => metrics.scrollHeight,
});

const queuedItem = (kind: "Queued" | "Compact", attachmentIds: readonly string[]) =>
  ({
    id: "queued-1",
    conversationId: "conversation-1",
    authorId: "member-1",
    kind,
    status: "Pending",
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Ship the release notes" }] }],
    },
    position: "a1",
    eventId: null,
    claimId: null,
    claimedAt: null,
    consumedAt: null,
    drainAttempts: 0,
    attachmentIds,
    createdAt: 0,
    updatedAt: 0,
    author: { id: "member-1", user: { firstName: "Ada", lastName: "Lovelace", image: null } },
  }) as unknown as QueuedMessageItem;

interface RowOptions {
  readonly kind?: "Queued" | "Compact";
  readonly turnActive?: boolean;
  readonly canSteer?: boolean;
  readonly overflowing?: boolean;
  readonly attachmentIds?: readonly string[];
  readonly attachmentRows?: readonly AttachmentRow[];
  readonly previews?: readonly AttachmentPreview[];
}

const renderRow = ({
  kind = "Queued",
  turnActive = true,
  canSteer = true,
  overflowing = false,
  attachmentIds = [],
  attachmentRows,
  previews = [],
}: RowOptions = {}) => {
  metrics.scrollHeight = overflowing ? LINE_HEIGHT_PX * 3 : LINE_HEIGHT_PX;
  synchronized.rows = attachmentRows;
  pending.previews = previews;

  const onRemove = vi.fn();
  const onSendNow = vi.fn();

  render(QueueMessageRow, {
    props: {
      item: queuedItem(kind, attachmentIds),
      showAvatar: false,
      pending: false,
      turnActive,
      canSteer,
      dragLabel: "message from Ada Lovelace",
      onRemove,
      onSendNow,
    },
  });

  return { onRemove, onSendNow };
};

const expandToggle = () => screen.getByRole("button", { name: "Expand message" });
const collapseToggle = () => screen.getByRole("button", { name: "Collapse message" });
const sendNow = () => screen.getByRole("button", { name: "Send now" });

afterEach(cleanup);

describe("QueueMessageRow", () => {
  it("keeps a long message on one line until it is expanded", async () => {
    renderRow({ overflowing: true });

    expect(document.querySelector(".line-clamp-1")).not.toBeNull();
    expect(document.querySelector(".line-clamp-none")).toBeNull();

    await fireEvent.click(expandToggle());

    expect(document.querySelector(".line-clamp-none")).not.toBeNull();
    expect(document.querySelector(".line-clamp-1")).toBeNull();
  });

  it("expands and collapses from the row control", async () => {
    renderRow({ overflowing: true });

    expect(expandToggle().getAttribute("aria-expanded")).toBe("false");

    await fireEvent.click(expandToggle());

    expect(collapseToggle().getAttribute("aria-expanded")).toBe("true");

    await fireEvent.click(collapseToggle());

    expect(expandToggle().getAttribute("aria-expanded")).toBe("false");
  });

  it("points the expand control at the message content", () => {
    renderRow({ overflowing: true });

    expect(expandToggle().getAttribute("aria-controls")).toBe(CONTENT_ID);
    expect(document.getElementById(CONTENT_ID)).not.toBeNull();
  });

  it.each(["Expand message", "Send now", "Remove from queue"])(
    "sizes the %s control for touch",
    (name) => {
      renderRow({ overflowing: true });

      const action = screen.getByRole("button", { name });

      expect(action.className).toContain("size-6");
      expect(action.className).toContain("[@media(hover:none)]:opacity-100");
    },
  );

  it("blocks compacting now while the turn is running", () => {
    renderRow({ kind: "Compact" });

    expect(sendNow().hasAttribute("disabled")).toBe(true);
    expect(sendNow().getAttribute("title")).toBe("Stop the current turn to compact now");
  });

  it("allows compacting now once the turn is idle", () => {
    renderRow({ kind: "Compact", turnActive: false });

    expect(sendNow().hasAttribute("disabled")).toBe(false);
    expect(sendNow().getAttribute("title")).toBe("Send now");
  });

  it("keeps send now available for a queued message during a turn", () => {
    renderRow();

    expect(sendNow().hasAttribute("disabled")).toBe(false);
    expect(sendNow().getAttribute("title")).toBe("Send now");
  });

  it("withholds send now during a turn the agent cannot steer", () => {
    renderRow({ canSteer: false });

    expect(screen.queryByRole("button", { name: "Send now" })).toBeNull();
    expect(screen.getByRole("button", { name: "Remove from queue" })).not.toBeNull();
  });

  it("offers send now to an agent that cannot steer once the turn is idle", () => {
    renderRow({ canSteer: false, turnActive: false });

    expect(sendNow().hasAttribute("disabled")).toBe(false);
  });

  it("names a synchronized attachment from its upload row", () => {
    renderRow({
      attachmentIds: ["file-1"],
      attachmentRows: [{ id: "file-1", fileName: "spec.pdf", mimeType: "application/pdf" }],
    });

    expect(screen.getByText("spec.pdf")).not.toBeNull();
    expect(screen.getByText("PDF")).not.toBeNull();
    expect(screen.getByTitle("spec.pdf · PDF")).not.toBeNull();
  });

  it("shows the local preview for an image that has not synchronized yet", () => {
    renderRow({
      attachmentIds: ["file-2"],
      previews: [
        {
          fileUploadId: "file-2",
          fileName: "shot.png",
          mimeType: "image/png",
          fileSize: 2048,
          previewUrl: "blob:shot",
        },
      ],
    });

    expect(screen.getByRole("img", { name: "shot.png" }).getAttribute("src")).toBe("blob:shot");
  });

  it("thumbnails a synchronized image from its thumbnail rung", () => {
    renderRow({
      attachmentIds: ["file-3"],
      attachmentRows: [{ id: "file-3", fileName: "diagram.png", mimeType: "image/png" }],
    });

    expect(screen.getByRole("img", { name: "diagram.png" }).getAttribute("src")).toBe(
      attachmentThumbUrl({ fileUploadId: "file-3", title: "diagram.png" }),
    );
  });

  it("holds a placeholder until the upload row synchronizes", () => {
    renderRow({ attachmentIds: ["file-4"] });

    expect(screen.getByRole("img", { name: "Queued file" })).not.toBeNull();
  });

  it("names the file when its remote thumbnail fails to load", async () => {
    renderRow({
      attachmentIds: ["file-5"],
      attachmentRows: [{ id: "file-5", fileName: "broken.png", mimeType: "image/png" }],
    });

    await fireEvent.error(screen.getByRole("img", { name: "broken.png" }));

    expect(screen.queryByRole("img", { name: "broken.png" })).toBeNull();
    expect(screen.getByTitle("broken.png · PNG")).not.toBeNull();
  });

  it("renders no attachment strip for a message without attachments", () => {
    renderRow();

    expect(document.querySelector(".flex-wrap")).toBeNull();
    expect(screen.queryByRole("img", { name: "Queued file" })).toBeNull();
  });
});
