import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { MAX_VIDEO_UPLOAD_BYTES } from "@reintersect/tiptap/isomorphic";
import {
  UPLOAD_PROVIDER_CONTEXT_KEY,
  type UploadProviderContext,
  VideoUploadSession,
  type VideoUploadStatus,
} from "@reintersect/tiptap-svelte";
import { probeVideoFile } from "@reintersect/ui/video-player";
import { createMutation } from "@tanstack/svelte-query";
import { Array, Effect, Option } from "effect";
import { getContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { toast } from "svelte-sonner";
import { pastedTextFileName } from "$lib/components/agents/composer/attachmentNames";
import {
  fileUploadNode,
  imageUploadNode,
  isLongText,
  summarizeLongText,
  videoUploadNode,
} from "./chatUploadNodes";
import { readFileDetails } from "./fileDetails";

export const MAX_CHAT_ATTACHMENTS = 20;

const MAX_FILE_BYTES = 100 * 1024 * 1024;
const MAX_CONCURRENT_UPLOADS = 3;

export type ChatAttachmentKind = "image" | "video" | "file" | "longText";

export type ChatAttachmentStatus = "queued" | "uploading" | "uploaded" | "failed";

export interface ChatComposerAttachment {
  readonly localId: string;
  readonly kind: ChatAttachmentKind;
  readonly file?: File;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly previewUrl?: string;
  readonly posterUrl?: string;
  readonly durationMs?: number;
  readonly excerpt?: string;
  readonly lineCount?: number;
  readonly status: ChatAttachmentStatus;
  readonly progress: number | null;
  readonly node?: JSONContent;
}

export interface ChatComposerDraft {
  readonly items: ReadonlyArray<ChatComposerAttachment>;
}

const SESSION_STATUS: Record<VideoUploadStatus, ChatAttachmentStatus> = {
  creating: "uploading",
  uploading: "uploading",
  paused: "uploading",
  offline: "uploading",
  completing: "uploading",
  done: "uploaded",
  failed: "failed",
  cancelled: "failed",
};

const UNKNOWN_PROGRESS: ReadonlySet<VideoUploadStatus> = new Set(["creating", "completing"]);

const kindOf = (mimeType: string) => {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";

  return "file";
};

const fitsSizeLimit = (file: File) =>
  file.size <= (kindOf(file.type) === "video" ? MAX_VIDEO_UPLOAD_BYTES : MAX_FILE_BYTES);

const revokePreviews = ({ previewUrl, posterUrl }: ChatComposerAttachment) => {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  if (posterUrl) URL.revokeObjectURL(posterUrl);
};

export const draftUploadNodes = ({ items }: ChatComposerDraft) =>
  Array.filterMap(items, ({ node }) => Option.fromNullable(node));

export const createChatComposerAttachments = () => {
  const uploadProvider = getContext<UploadProviderContext | undefined>(UPLOAD_PROVIDER_CONTEXT_KEY);
  if (uploadProvider === undefined) throw new Error("Upload provider context not found");

  const uploadMutation = createMutation(() => uploadProvider.uploadMutationOptions);

  let items = $state<ChatComposerAttachment[]>([]);
  const sessions = new SvelteMap<string, VideoUploadSession>();
  const controllers = new Map<string, AbortController>();
  const lifecycle = new AbortController();

  const live = (item: ChatComposerAttachment) =>
    Option.match(Option.fromNullable(sessions.get(item.localId)), {
      onNone: () => item,
      onSome: (session) => ({
        ...item,
        status: SESSION_STATUS[session.status],
        progress: UNKNOWN_PROGRESS.has(session.status) ? null : session.progress,
      }),
    });

  const current = () => items.map(live);

  const find = (localId: string) => items.find((item) => item.localId === localId);

  const replace = (localId: string, update: Partial<ChatComposerAttachment>) => {
    items = items.map((item) => (item.localId === localId ? { ...item, ...update } : item));
  };

  const uploadFile = async (item: ChatComposerAttachment, file: File) => {
    const controller = new AbortController();
    const details =
      item.kind === "image"
        ? Promise.resolve({ pages: null, preview: null })
        : Effect.runPromise(readFileDetails(file));

    controllers.set(item.localId, controller);
    replace(item.localId, { status: "uploading", progress: null });

    try {
      const [{ id }, fileDetails] = await Promise.all([
        uploadMutation.mutateAsync({ file, abortSignal: controller.signal }),
        details,
      ]);
      if (controller.signal.aborted) return;

      const uploaded = {
        id,
        fileName: item.fileName,
        mimeType: item.mimeType,
        fileSize: item.fileSize,
      };
      const node =
        item.kind === "image" ? imageUploadNode(uploaded) : fileUploadNode(uploaded, fileDetails);

      replace(item.localId, { status: "uploaded", progress: 100, node });
    } catch {
      if (!controller.signal.aborted) replace(item.localId, { status: "failed", progress: null });
    } finally {
      controllers.delete(item.localId);
      drain();
    }
  };

  const uploadVideo = async (item: ChatComposerAttachment, file: File) => {
    const { durationMs, aspectRatio, posterBlob } = await probeVideoFile(file);
    if (lifecycle.signal.aborted || find(item.localId) === undefined) return;

    const session = new VideoUploadSession({
      placeholderId: item.localId,
      file,
      provider: uploadProvider.videoUpload,
      meta: {
        title: item.fileName,
        type: item.mimeType,
        size: item.fileSize,
        durationMs,
        aspectRatio,
        surface: "messages",
      },
      onDone: (attrs) => {
        sessions.delete(item.localId);
        replace(item.localId, { status: "uploaded", progress: 100, node: videoUploadNode(attrs) });
      },
      onCancelled: () => sessions.delete(item.localId),
    });

    replace(item.localId, {
      posterUrl: posterBlob === null ? undefined : URL.createObjectURL(posterBlob),
      durationMs: durationMs ?? undefined,
    });
    sessions.set(item.localId, session);
    await session.start();
  };

  const drain = () => {
    if (lifecycle.signal.aborted) return;

    const files = current().filter(({ kind }) => kind !== "video");
    const busy = files.filter(({ status }) => status === "uploading").length;
    const next = files
      .filter(({ status }) => status === "queued")
      .slice(0, Math.max(0, MAX_CONCURRENT_UPLOADS - busy));

    for (const item of next) {
      if (item.file) void uploadFile(item, item.file);
    }
  };

  const queue = (incoming: ReadonlyArray<ChatComposerAttachment>) => {
    items = [...items, ...incoming];

    for (const item of incoming) {
      if (item.kind === "video" && item.file) void uploadVideo(item, item.file);
    }

    drain();
  };

  const attachmentFor = (file: File) => {
    const kind = kindOf(file.type);

    return {
      localId: createId(),
      kind,
      file,
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      fileSize: file.size,
      previewUrl: kind === "image" ? URL.createObjectURL(file) : undefined,
      status: kind === "video" ? "uploading" : "queued",
      progress: null,
    } satisfies ChatComposerAttachment;
  };

  const add = (files: ReadonlyArray<File>) => {
    const [tooLarge, sized] = Array.partition(files, fitsSizeLimit);
    const accepted = sized.slice(0, Math.max(0, MAX_CHAT_ATTACHMENTS - items.length));

    if (tooLarge.length > 0) {
      toast.error(m.circle_chat_composer_attachment_too_large({ count: tooLarge.length }));
    }
    if (accepted.length < sized.length) {
      toast.error(m.circle_chat_composer_attachment_limit({ max: MAX_CHAT_ATTACHMENTS }));
    }

    queue(accepted.map(attachmentFor));
  };

  const addLongText = (text: string) => {
    if (items.length >= MAX_CHAT_ATTACHMENTS) {
      toast.error(m.circle_chat_composer_attachment_limit({ max: MAX_CHAT_ATTACHMENTS }));
      return;
    }

    const file = new File([text], pastedTextFileName(), { type: "text/plain" });

    queue([{ ...attachmentFor(file), kind: "longText", ...summarizeLongText(text) }]);
  };

  const addClipboard = (clipboard: DataTransfer | null) => {
    const files = [...(clipboard?.files ?? [])];
    const text = clipboard?.getData("text/plain") ?? "";

    if (files.length > 0) {
      add(files);
      return true;
    }
    if (!isLongText(text)) return false;

    addLongText(text);
    return true;
  };

  const remove = (localId: string) => {
    const item = find(localId);

    controllers.get(localId)?.abort();
    sessions.get(localId)?.abort();
    sessions.delete(localId);
    if (item) revokePreviews(item);
    items = items.filter((candidate) => candidate.localId !== localId);
    drain();
  };

  const retry = (localId: string) => {
    const item = find(localId);
    const session = sessions.get(localId);
    if (item?.file === undefined) return;

    if (session) {
      void session.retry();
      return;
    }
    if (item.kind === "video") {
      void uploadVideo(item, item.file);
      return;
    }

    replace(localId, { status: "queued", progress: null });
    drain();
  };

  const take = () => {
    const draft = { items: current() };
    items = [];

    return draft;
  };

  const putBack = (draft: ChatComposerDraft) => {
    items = [...draft.items, ...items];
  };

  const release = (draft: ChatComposerDraft) => {
    for (const item of draft.items) revokePreviews(item);
  };

  $effect(() => () => {
    lifecycle.abort();
    for (const controller of controllers.values()) controller.abort();
    for (const session of sessions.values()) session.abort();
    for (const item of items) revokePreviews(item);
  });

  return {
    add,
    addClipboard,
    remove,
    retry,
    take,
    putBack,
    release,
    get items() {
      return current();
    },
    get hasAttachments() {
      return items.length > 0;
    },
    get isReady() {
      return current().every(({ status }) => status === "uploaded");
    },
  };
};

export type ChatComposerAttachments = ReturnType<typeof createChatComposerAttachments>;
