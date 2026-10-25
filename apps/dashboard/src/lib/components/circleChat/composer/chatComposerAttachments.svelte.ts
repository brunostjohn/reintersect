import type { ChatUploadClient } from "./chatUpload.svelte";
import type { ChatAttachmentKind, ChatUploadSource, VoiceRecording } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { MAX_VIDEO_UPLOAD_BYTES } from "@reintersect/tiptap/isomorphic";
import {
  UPLOAD_PROVIDER_CONTEXT_KEY,
  type UploadProviderContext,
} from "@reintersect/tiptap-svelte";
import { Array } from "effect";
import { getContext } from "svelte";
import { toast } from "svelte-sonner";
import { pastedTextFileName } from "$lib/components/agents/composer/attachmentNames";
import { useChatFileUpload } from "./chatFileUpload";
import { ChatUpload, drainUploads } from "./chatUpload.svelte";
import { isLongText, summarizeLongText } from "./chatUploadNodes";

export const MAX_CHAT_ATTACHMENTS = 20;

const MAX_FILE_BYTES = 100 * 1024 * 1024;

const kindOf = (mimeType: string): ChatAttachmentKind => {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";

  return "file";
};

const fitsSizeLimit = (file: File) =>
  file.size <= (kindOf(file.type) === "video" ? MAX_VIDEO_UPLOAD_BYTES : MAX_FILE_BYTES);

const sourceFor = (file: File): ChatUploadSource => {
  const kind = kindOf(file.type);

  return {
    localId: createId(),
    kind,
    file,
    fileName: file.name,
    mimeType: file.type || "application/octet-stream",
    fileSize: file.size,
    previewUrl: kind === "image" ? URL.createObjectURL(file) : undefined,
  };
};

export const voiceUpload = ({ file, ...voice }: VoiceRecording) =>
  new ChatUpload({ ...sourceFor(file), kind: "voice", mimeType: voice.mimeType, voice });

export const useChatUploadClient = (): ChatUploadClient => {
  const upload = useChatFileUpload();
  const uploadProvider = getContext<UploadProviderContext | undefined>(UPLOAD_PROVIDER_CONTEXT_KEY);
  if (uploadProvider === undefined) throw new Error("Upload provider context not found");

  return { upload, videoUpload: uploadProvider.videoUpload };
};

export const createChatComposerAttachments = () => {
  const client = useChatUploadClient();

  let uploads = $state.raw<ReadonlyArray<ChatUpload>>([]);
  const lifecycle = new AbortController();

  const drain = () => {
    if (!lifecycle.signal.aborted) drainUploads(uploads, client);
  };

  const hold = (incoming: ReadonlyArray<ChatUpload>) => {
    for (const upload of incoming) upload.own(drain);
  };

  const queue = (incoming: ReadonlyArray<ChatUpload>) => {
    hold(incoming);
    uploads = [...uploads, ...incoming];
    drain();
  };

  const add = (files: ReadonlyArray<File>) => {
    const [tooLarge, sized] = Array.partition(files, fitsSizeLimit);
    const accepted = sized.slice(0, Math.max(0, MAX_CHAT_ATTACHMENTS - uploads.length));

    if (tooLarge.length > 0) {
      toast.error(m.circle_chat_composer_attachment_too_large({ count: tooLarge.length }));
    }
    if (accepted.length < sized.length) {
      toast.error(m.circle_chat_composer_attachment_limit({ max: MAX_CHAT_ATTACHMENTS }));
    }

    queue(accepted.map((file) => new ChatUpload(sourceFor(file))));
  };

  const addLongText = (text: string) => {
    if (uploads.length >= MAX_CHAT_ATTACHMENTS) {
      toast.error(m.circle_chat_composer_attachment_limit({ max: MAX_CHAT_ATTACHMENTS }));
      return;
    }

    const file = new File([text], pastedTextFileName(), { type: "text/plain" });

    queue([new ChatUpload({ ...sourceFor(file), kind: "longText", ...summarizeLongText(text) })]);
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
    const upload = uploads.find((candidate) => candidate.localId === localId);

    upload?.abort();
    upload?.revoke();
    uploads = uploads.filter((candidate) => candidate.localId !== localId);
    drain();
  };

  const retry = (localId: string) => {
    uploads.find((candidate) => candidate.localId === localId)?.retry();
    drain();
  };

  const take = () => {
    const taken = uploads;
    uploads = [];

    return taken;
  };

  const putBack = (returned: ReadonlyArray<ChatUpload>) => {
    hold(returned);
    uploads = [...returned, ...uploads];
    drain();
  };

  const release = (released: ReadonlyArray<ChatUpload>) => {
    for (const upload of released) upload.revoke();
  };

  $effect(() => () => {
    lifecycle.abort();
    for (const upload of uploads) {
      upload.abort();
      upload.revoke();
    }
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
      return uploads.map(({ attachment }) => attachment);
    },
    get hasAttachments() {
      return uploads.length > 0;
    },
    get isReady() {
      return uploads.every(({ status }) => status === "uploaded");
    },
    get hasFailed() {
      return uploads.some(({ status }) => status === "failed");
    },
  };
};

export type ChatComposerAttachments = ReturnType<typeof createChatComposerAttachments>;
