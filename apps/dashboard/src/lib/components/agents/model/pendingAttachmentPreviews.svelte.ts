import { SvelteMap } from "svelte/reactivity";

export const PENDING_PREVIEWS_LIMIT = 12;

export interface PendingAttachmentPreview {
  readonly fileUploadId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly previewUrl?: string;
}

const NO_PREVIEWS: readonly PendingAttachmentPreview[] = [];

const revokePreviewUrl = (preview: PendingAttachmentPreview) => {
  if (preview.previewUrl === undefined || typeof URL.revokeObjectURL !== "function") return;

  URL.revokeObjectURL(preview.previewUrl);
};

class PendingAttachmentPreviews {
  readonly #entries = new SvelteMap<string, readonly PendingAttachmentPreview[]>();

  hold(userMessageId: string, previews: readonly PendingAttachmentPreview[]) {
    this.drop(userMessageId);
    this.#entries.set(userMessageId, previews);

    while (this.#entries.size > PENDING_PREVIEWS_LIMIT) {
      const oldest = this.#entries.keys().next().value;

      if (oldest === undefined) return;

      this.drop(oldest);
    }
  }

  read(userMessageId: string) {
    return this.#entries.get(userMessageId) ?? NO_PREVIEWS;
  }

  reclaim(userMessageId: string) {
    const previews = this.#entries.get(userMessageId) ?? NO_PREVIEWS;

    this.#entries.delete(userMessageId);

    return previews;
  }

  settle(userMessageId: string, fileUploadId: string) {
    const previews = this.#entries.get(userMessageId);

    if (previews === undefined) return;

    const remaining = previews.filter((preview) => {
      if (preview.fileUploadId !== fileUploadId) return true;

      revokePreviewUrl(preview);

      return false;
    });

    if (remaining.length === 0) this.#entries.delete(userMessageId);
    else this.#entries.set(userMessageId, remaining);
  }

  drop(userMessageId: string) {
    const previews = this.#entries.get(userMessageId);

    if (previews === undefined) return;

    for (const preview of previews) revokePreviewUrl(preview);

    this.#entries.delete(userMessageId);
  }
}

export const pendingAttachmentPreviews = new PendingAttachmentPreviews();
