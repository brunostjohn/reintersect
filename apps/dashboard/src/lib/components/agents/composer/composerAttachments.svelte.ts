import type { AgentAttachmentSource } from "$lib/analytics/types";
import type { PendingAttachmentPreview } from "$lib/components/agents/model";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { probeVideoFile } from "@reintersect/ui/video-player";
import { Array, Effect, Option } from "effect";
import { watch } from "runed";
import { toast } from "svelte-sonner";
import { analytics } from "$lib/analytics";
import { usePendingSendContext } from "$lib/components/agents/hooks/pendingSendContext.svelte";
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
  readonly userMessageId: string;
  readonly id?: string;
  readonly file?: File;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly source: AgentAttachmentSource;
  readonly previewUrl?: string;
  readonly posterUrl?: string;
  readonly durationMs?: number;
  readonly status: ComposerAttachmentStatus;
  readonly progress: number;
}

export interface ComposerDraft {
  readonly conversationId: string;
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

const revokeObjectUrls = ({ previewUrl, posterUrl }: ComposerAttachment) => {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  if (posterUrl) URL.revokeObjectURL(posterUrl);
};

export const createComposerAttachments = (conversationId: () => string) => {
  const pendingSends = usePendingSendContext();

  let userMessageId = $state(createId());
  let items = $state<ComposerAttachment[]>([]);
  let activeUploads = $state(0);
  const uploadControllers = new Map<string, AbortController>();
  const reservationIds = new Map<string, string>();
  const sentDraftMessageIds = new Set<string>();
  const restoreGeneration = { current: 0 };
  const lifecycle = new AbortController();

  const replace = (localId: string, update: Partial<ComposerAttachment>) => {
    items = items.map((item) => (item.localId === localId ? { ...item, ...update } : item));
  };

  const probeVideo = async (localId: string, file: File) => {
    const { posterBlob, durationMs } = await probeVideoFile(file);
    if (lifecycle.signal.aborted || !items.some((item) => item.localId === localId)) return;

    replace(localId, {
      posterUrl: posterBlob === null ? undefined : URL.createObjectURL(posterBlob),
      durationMs: durationMs ?? undefined,
    });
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
      if (controller.signal.aborted) throw new Error("cancelled");
      const reserved = await apiEffect(
        Effect.gen(function* () {
          const client = yield* AgentAttachmentClient;
          return yield* client.reserve({
            conversationId: item.conversationId,
            userMessageId: item.userMessageId,
            fileName: item.fileName,
            mimeType: item.mimeType,
            fileSize: item.fileSize,
            source: item.source,
          });
        }),
      );
      reservationIds.set(localId, reserved.attachment.id);
      replace(localId, { id: reserved.attachment.id });
      if (controller.signal.aborted) throw new Error("cancelled");
      const etag = await putFile({
        url: reserved.uploadUrl,
        file,
        signal: controller.signal,
        onProgress: (progress) => replace(localId, { progress }),
      });
      if (etag === "") throw new Error("storage");
      if (controller.signal.aborted) throw new Error("cancelled");

      const completed = await apiEffect(
        Effect.gen(function* () {
          const client = yield* AgentAttachmentClient;
          return yield* client.complete(reserved.attachment.id, etag);
        }),
      );
      if (controller.signal.aborted) throw new Error("cancelled");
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
          conversation_id: item.conversationId,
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
    if (lifecycle.signal.aborted) return;
    const slots = MAX_CONCURRENT_UPLOADS - activeUploads;
    if (slots <= 0) return;
    const queued = items.filter((item) => item.status === "queued").slice(0, slots);
    await Promise.all(queued.map((item) => upload(item.localId)));
  };

  const add = (files: readonly File[], source: AgentAttachmentSource) => {
    const incomingBytes = files.reduce((total, file) => total + file.size, 0);
    const currentBytes = items.reduce((total, item) => total + item.fileSize, 0);
    if (currentBytes + incomingBytes > MAX_MESSAGE_BYTES) {
      toast.error(m.agents_attachments_too_large({ count: files.length }));
      return;
    }

    const added = files.map((file) => ({
      localId: createId(),
      conversationId: conversationId(),
      userMessageId,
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

    for (const item of added) {
      if (item.mimeType.startsWith("video/")) void probeVideo(item.localId, item.file);
    }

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

    if (item !== undefined) revokeObjectUrls(item);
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
      toast.error(m.agents_attachments_retry_unavailable());
      void remove(localId);
      return;
    }

    replace(localId, { status: "queued", progress: 0 });
    void drain();
  };

  const take = (): ComposerDraft => {
    const draft = {
      conversationId: conversationId(),
      userMessageId,
      items: items.map((item) => ({ ...item, posterUrl: undefined })),
    };

    for (const { posterUrl } of items) if (posterUrl) URL.revokeObjectURL(posterUrl);

    pendingAttachmentPreviews.hold(userMessageId, Array.filterMap(items, toPendingPreview));
    sentDraftMessageIds.add(userMessageId);
    items = [];
    userMessageId = createId();

    return draft;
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
    toast.error(m.agents_attachments_send_failed());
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

    if (lifecycle.signal.aborted || token !== restoreGeneration.current) return;

    const {
      items: restoredItems,
      userMessageId: restoredMessageId,
      discarded,
    } = mergeRestoredAttachments({
      current: items,
      restored,
      currentUserMessageId: userMessageId,
      conversationId: targetConversationId,
      inFlightUserMessageIds: new Set([...sentDraftMessageIds, ...pendingSends.keys()]),
    });

    items = [...restoredItems];
    userMessageId = restoredMessageId;

    for (const item of discarded) revokeObjectUrls(item);
    if (discarded.length > 0) {
      toast.info(m.agents_attachments_stay_with_conversation());
    }
  };

  watch(conversationId, (targetConversationId) => {
    const foreign = items.filter((item) => item.conversationId !== targetConversationId);
    for (const item of foreign) {
      uploadControllers.get(item.localId)?.abort();
      revokeObjectUrls(item);
    }
    if (foreign.length > 0) {
      items = items.filter((item) => item.conversationId === targetConversationId);
      userMessageId = createId();
      toast.info(m.agents_attachments_stay_with_conversation());
    }
    restoreGeneration.current += 1;
    void restore(targetConversationId, restoreGeneration.current);
  });

  $effect(() => () => {
    lifecycle.abort();
    for (const controller of uploadControllers.values()) controller.abort();
    for (const item of items) revokeObjectUrls(item);
  });

  return {
    add,
    remove,
    retry,
    take,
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
