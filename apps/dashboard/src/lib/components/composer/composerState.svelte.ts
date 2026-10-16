import type { JSONContent } from "@tiptap/core";
import type { ComposerEntrypoint } from "$lib/analytics";
import type { ComposerSource } from "./types";
import { analytics } from "$lib/analytics";

interface OpenComposerOptions {
  entrypoint: ComposerEntrypoint;
  circleId?: string;
  content?: JSONContent;
}

const createComposerState = () => {
  let open = $state(false);
  let pendingCircleId = $state<string | null>(null);
  let pendingContent = $state.raw<JSONContent | null>(null);
  let source = $state<ComposerSource>({ type: "working" });
  let pendingSavedDraftId = $state<string | null>(null);

  return {
    set open(value: boolean) {
      open = value;
    },
    get open() {
      return open;
    },
    get source() {
      return source;
    },
    openFrom({ circleId, entrypoint, content }: OpenComposerOptions) {
      if (open) return;

      pendingCircleId = circleId ?? null;
      pendingContent = content ?? null;
      source = { type: "working" };
      analytics.capture("composer_opened", { target_circle_id: circleId, entrypoint });
      open = true;
    },
    openSavedDraft(draftId: string) {
      if (open) {
        pendingSavedDraftId = draftId;
        open = false;
        return;
      }

      source = { type: "draft", draftId };
      analytics.capture("composer_opened", { entrypoint: "saved_draft" });
      open = true;
    },
    finishWorkingSession() {
      source = { type: "working" };
    },
    takePendingSavedDraftId() {
      const draftId = pendingSavedDraftId;
      pendingSavedDraftId = null;
      return draftId;
    },
    takePendingCircleId() {
      const circleId = pendingCircleId;
      pendingCircleId = null;
      return circleId;
    },
    takePendingContent() {
      const content = pendingContent;
      pendingContent = null;
      return content;
    },
  };
};

export const composerState = createComposerState();
