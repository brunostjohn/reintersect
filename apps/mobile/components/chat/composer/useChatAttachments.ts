import type { ChatAttachmentSource, ChatComposerAttachment } from "./chatAttachmentQueue";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { Cause, Exit, Option } from "effect";
import { useEffect, useRef, useState } from "react";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { showToast } from "@/lib/toast";
import { discardPastedText, pastedTextSource } from "./attachmentSources";
import {
  acceptAttachments,
  attachmentKindOf,
  attachmentsReady,
  MAX_CHAT_ATTACHMENTS,
  uploadsToStart,
} from "./chatAttachmentQueue";
import { longTextPreview, summarizeLongText } from "./chatUploadNodes";
import { uploadAttachment } from "./uploadAttachment";

export interface ChatComposerDraft {
  readonly items: ReadonlyArray<ChatComposerAttachment>;
}

const queued = (source: ChatAttachmentSource): ChatComposerAttachment => ({
  ...source,
  localId: createId(),
  kind: attachmentKindOf(source.mimeType),
  status: "queued",
});

const showLimitToast = () =>
  showToast({
    kind: "error",
    title: m.circle_chat_composer_attachment_limit({ max: MAX_CHAT_ATTACHMENTS }),
  });

const discardFiles = (items: ReadonlyArray<ChatComposerAttachment>) => {
  for (const item of items) {
    if (item.kind === "longText") discardPastedText(item.uri);
  }
};

export const useChatAttachments = () => {
  const [items, setItems] = useState<ReadonlyArray<ChatComposerAttachment>>([]);
  const current = useRef(items);
  const uploads = useRef(new Map<string, AbortController>());

  const commit = (next: ReadonlyArray<ChatComposerAttachment>) => {
    current.current = next;
    setItems(next);
  };

  const patch = (localId: string, update: Partial<ChatComposerAttachment>) =>
    commit(
      current.current.map((item) => (item.localId === localId ? { ...item, ...update } : item)),
    );

  const start = (item: ChatComposerAttachment) => {
    const controller = new AbortController();

    uploads.current.set(item.localId, controller);
    patch(item.localId, { status: "uploading" });
    void ReintersectClientRuntime.runPromiseExit(uploadAttachment(item), {
      signal: controller.signal,
    }).then((exit) => {
      uploads.current.delete(item.localId);
      if (controller.signal.aborted) return;

      Exit.match(exit, {
        onFailure: (cause) => {
          captureException(Cause.squash(cause));
          patch(item.localId, { status: "failed" });
        },
        onSuccess: (node) => patch(item.localId, { status: "uploaded", node }),
      });
      drain();
    });
  };

  const drain = () => {
    for (const item of uploadsToStart(current.current)) start(item);
  };

  const add = (sources: ReadonlyArray<ChatAttachmentSource>) => {
    const { accepted, tooLarge, overLimit } = acceptAttachments({
      incoming: sources,
      existing: current.current.length,
    });

    if (tooLarge > 0) {
      showToast({
        kind: "error",
        title: m.mobile_chat_composer_attachment_too_large({ count: tooLarge }),
      });
    }
    if (overLimit > 0) showLimitToast();

    commit([...current.current, ...accepted.map(queued)]);
    drain();
  };

  const addLongText = (text: string) => {
    if (current.current.length >= MAX_CHAT_ATTACHMENTS) {
      showLimitToast();
      return true;
    }

    return Option.match(pastedTextSource(text), {
      onNone: () => false,
      onSome: (source) => {
        const item = {
          ...queued(source),
          kind: "longText" as const,
          preview: longTextPreview(text),
          ...summarizeLongText(text),
        };

        commit([...current.current, item]);
        drain();
        return true;
      },
    });
  };

  const remove = (localId: string) => {
    uploads.current.get(localId)?.abort();
    uploads.current.delete(localId);
    discardFiles(current.current.filter((item) => item.localId === localId));
    commit(current.current.filter((item) => item.localId !== localId));
    drain();
  };

  const retry = (localId: string) => {
    if (!current.current.some((item) => item.localId === localId && item.status === "failed")) {
      return;
    }

    patch(localId, { status: "queued" });
    drain();
  };

  const take = () => {
    const draft = { items: current.current };
    commit([]);

    return draft;
  };

  const putBack = (draft: ChatComposerDraft) => commit([...draft.items, ...current.current]);

  const release = (draft: ChatComposerDraft) => discardFiles(draft.items);

  useEffect(() => {
    const running = uploads.current;

    return () => {
      for (const controller of running.values()) controller.abort();
    };
  }, []);

  return {
    items,
    hasAttachments: items.length > 0,
    isReady: attachmentsReady(items),
    add,
    addLongText,
    remove,
    retry,
    take,
    putBack,
    release,
  };
};

export type ChatAttachments = ReturnType<typeof useChatAttachments>;
