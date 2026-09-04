import type { AgentAttachmentSource } from "$lib/analytics/types";
import type { PendingAttachmentPreview } from "$lib/components/agents/model";
import { createId } from "@paralleldrive/cuid2";
import { Array, Effect, Option } from "effect";
import { watch } from "runed";
import { toast } from "svelte-sonner";
import { analytics } from "$lib/analytics";
import { pendingAttachmentPreviews } from "$lib/components/agents/model";
import { AgentAttachmentClient } from "$lib/effect";
import { mergeRestoredAttachments } from "./composerAttachmentRestore";
import {
  apiEffect,
  mediaCategory,
  putFile,
  uploadFailureCategory,
} from "./composerAttachmentUpload";

const MAX_MESSAGE_BYTES = 250 * 1024 * 1024;
const MAX_CONCURRENT_UPLOADS = 3;
const MAX_TRANSIENT_RETRIES = 2;

export type ComposerAttachmentStatus = "queued" | "uploading" | "uploaded" | "failed";

export interface ComposerAttachment {
  readonly localId: string;
  readonly conversationId: string;
  readonly id?: string;
  readonly file?: File;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly source: AgentAttachmentSource;
  readonly previewUrl?: string;
  readonly status: ComposerAttachmentStatus;
  readonly progress: number;
}

export interface ComposerDraft {
  readonly userMessageId: string;
  readonly items: readonly ComposerAttachment[];
}

const toPendingPreview = (item: ComposerAttachment): Option.Option<PendingAttachmentPreview> =>
  item.id === undefined
    ? Option.none()
    : Option.some({
        fileUploadId: item.id,
        fileName: item.fileName,
        mimeType: item.mimeType,
        fileSize: item.fileSize,
        previewUrl: item.previewUrl,
      });

export const createComposerAttachments = (conversationId: () => string) => {
  let userMessageId = $state(createId());
  let items = $state<ComposerAttachment[]>([]);
  let activeUploads = $state(0);
  const uploadControllers = new Map<string, AbortController>();
  const reservationIds = new Map<string, string>();
  const sentDraftMessageIds = new Set<string>();
  const restoreGeneration = { current: 0 };

  const replace = (localId: string, update: Partial<ComposerAttachment>) => {
    items = items.map((item) => (item.localId === localId ? { ...item, ...update } : item));
  };

  const cancelAttachment = (attachmentId: string) =>
    apiEffect(
      Effect.gen(function* () {
        const client = yield* AgentAttachmentClient;
        return yield* client.cancel(attachmentId);
      }),
    ).catch(() => undefined);

  const cancelReservation = async (localId: string) => {
    const attachmentId =
      reservationIds.get(localId) ?? items.find((item) => item.localId === localId)?.id;
    if (attachmentId === undefined) return;

    await cancelAttachment(attachmentId);
    reservationIds.delete(localId);
    replace(localId, { id: undefined });
  };

  const upload = async (localId: string) => {
    const item = items.find((candidate) => candidate.localId === localId);
    if (item?.file === undefined) return;
    const { file } = item;
    const controller = new AbortController();

    activeUploads += 1;
    uploadControllers.set(localId, controller);
    replace(localId, { status: "uploading", progress: 0 });

    const run = async () => {
      const reserved = await apiEffect(
        Effect.gen(function* () {
          const client = yield* AgentAttachmentClient;
          return yield* client.reserve({
            conversationId: conversationId(),
            userMessageId,
            fileName: item.fileName,
            mimeType: item.mimeType,
            fileSize: item.fileSize,
            source: item.source,
          });
        }),
      );
      reservationIds.set(localId, reserved.attachment.id);
      replace(localId, { id: reserved.attachment.id });
      const etag = await putFile({
        url: reserved.uploadUrl,
        file,
        signal: controller.signal,
        onProgress: (progress) => replace(localId, { progress }),
      });
      if (etag === "") throw new Error("storage");

      const completed = await apiEffect(
        Effect.gen(function* () {
          const client = yield* AgentAttachmentClient;
          return yield* client.complete(reserved.attachment.id, etag);
        }),
      );
      replace(localId, { id: completed.id, status: "uploaded", progress: 100 });
    };

    const attempt = async (attemptNumber: number): Promise<void> => {
      try {
        await run();
      } catch (error) {
        const category = uploadFailureCategory(error);
        await cancelReservation(localId);
        if (category === "cancelled") return;
        if (
          (category === "network" || category === "storage") &&
          attemptNumber < MAX_TRANSIENT_RETRIES
        ) {
          return attempt(attemptNumber + 1);
        }
        replace(localId, { status: "failed" });
        analytics.capture("agent_attachment_upload_failed", {
          conversation_id: conversationId(),
          source: item.source,
          media_category: mediaCategory(item.mimeType),
          retryable: category === "network" || category === "storage",
          failure_category: category,
        });
      }
    };

    await attempt(0);
    uploadControllers.delete(localId);
    reservationIds.delete(localId);
    activeUploads -= 1;
    void drain();
  };

  const drain = async () => {
    const slots = MAX_CONCURRENT_UPLOADS - activeUploads;
    if (slots <= 0) return;
    const queued = items.filter((item) => item.status === "queued").slice(0, slots);
    await Promise.all(queued.map((item) => upload(item.localId)));
  };

  const add = (files: readonly File[], source: AgentAttachmentSource) => {
    const incomingBytes = files.reduce((total, file) => total + file.size, 0);
    const currentBytes = items.reduce((total, item) => total + item.fileSize, 0);
    if (currentBytes + incomingBytes > MAX_MESSAGE_BYTES) {
      toast.error(
        `Couldn't add ${files.length === 1 ? "that file" : "those files"}. Attachments can total at most 250 MB.`,
      );
      return;
    }

    const added = files.map((file) => ({
      localId: createId(),
      conversationId: conversationId(),
      file,
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      fileSize: file.size,
      source,
      previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
      status: "queued" as const,
      progress: 0,
    }));
    items = [...items, ...added];

    analytics.capture("agent_attachment_added", {
      conversation_id: conversationId(),
      source,
      attachment_count: added.length,
      total_bytes: incomingBytes,
      media_categories: [...new Set(added.map((item) => mediaCategory(item.mimeType)))],
    });
    void drain();
  };

  const remove = async (localId: string) => {
    const item = items.find((candidate) => candidate.localId === localId);
    const controller = uploadControllers.get(localId);
    const attachmentId = reservationIds.get(localId) ?? item?.id;

    if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
    items = items.filter((candidate) => candidate.localId !== localId);

    if (controller !== undefined) {
      controller.abort();
      return;
    }
    if (attachmentId === undefined) return;

    reservationIds.delete(localId);
    await cancelAttachment(attachmentId);
  };

  const retry = (localId: string) => {
    const item = items.find((candidate) => candidate.localId === localId);

    if (item !== undefined && item.file === undefined) {
      toast.error("Couldn't retry that upload. Attach the file again.");
      void remove(localId);
      return;
    }

    replace(localId, { status: "queued", progress: 0 });
    void drain();
  };

  const take = (): ComposerDraft => {
    const draft = { userMessageId, items };

    pendingAttachmentPreviews.hold(userMessageId, Array.filterMap(items, toPendingPreview));
    sentDraftMessageIds.add(userMessageId);
    items = [];
    userMessageId = createId();

    return draft;
  };

  const finalize = async (draft: ComposerDraft) => {
    const attachmentIds = Array.filterMap(draft.items, (item) => Option.fromNullable(item.id));
    if (attachmentIds.length === 0) return attachmentIds;

    await apiEffect(
      Effect.gen(function* () {
        const client = yield* AgentAttachmentClient;
        return yield* client.finalize({
          conversationId: conversationId(),
          userMessageId: draft.userMessageId,
          attachmentIds,
        });
      }),
    );
    return attachmentIds;
  };

  const putBack = ({ userMessageId: draftMessageId, items: draftItems }: ComposerDraft) => {
    sentDraftMessageIds.delete(draftMessageId);

    if (items.length === 0) {
      pendingAttachmentPreviews.reclaim(draftMessageId);
      items = draftItems.map((item) => ({ ...item, status: "uploaded" as const, progress: 100 }));
      userMessageId = draftMessageId;
      return;
    }

    pendingAttachmentPreviews.drop(draftMessageId);
    for (const item of draftItems) if (item.id !== undefined) void cancelAttachment(item.id);
    toast.error("Couldn't send those attachments. Attach them again.");
  };

  const release = ({ userMessageId: draftMessageId }: ComposerDraft) => {
    sentDraftMessageIds.delete(draftMessageId);
    pendingAttachmentPreviews.drop(draftMessageId);
  };

  const restore = async (targetConversationId: string, token: number) => {
    const restored = await apiEffect(
      Effect.gen(function* () {
        const client = yield* AgentAttachmentClient;
        return yield* client.restore(targetConversationId);
      }),
    ).catch(() => []);

    if (token !== restoreGeneration.current) return;

    const {
      items: restoredItems,
      userMessageId: restoredMessageId,
      discarded,
    } = mergeRestoredAttachments({
      current: items,
      restored,
      currentUserMessageId: userMessageId,
      conversationId: targetConversationId,
      inFlightUserMessageIds: sentDraftMessageIds,
    });

    items = [...restoredItems];
    userMessageId = restoredMessageId;

    for (const item of discarded) if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    if (discarded.length > 0) {
      toast.info("Attachments stay with the conversation they were added to");
    }
  };

  watch(conversationId, (targetConversationId) => {
    restoreGeneration.current += 1;
    void restore(targetConversationId, restoreGeneration.current);
  });

  $effect(() => () => {
    for (const item of items) if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
  });

  return {
    add,
    remove,
    retry,
    take,
    finalize,
    putBack,
    release,
    get userMessageId() {
      return userMessageId;
    },
    get items() {
      return items;
    },
    get hasAttachments() {
      return items.length > 0;
    },
    get isReady() {
      return items.every((item) => item.status === "uploaded");
    },
  };
};

export type ComposerAttachments = ReturnType<typeof createComposerAttachments>;
