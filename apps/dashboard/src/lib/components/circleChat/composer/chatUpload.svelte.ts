import type { VideoUploadProvider, VideoUploadStatus } from "@reintersect/tiptap-svelte";
import type { JSONContent } from "@tiptap/core";
import type {
  ChatAttachmentStatus,
  ChatComposerAttachment,
  ChatFileUpload,
  ChatUploadSource,
} from "./types";
import { VideoUploadSession } from "@reintersect/tiptap-svelte";
import { probeVideoFile } from "@reintersect/ui/video-player";
import { Array, Effect, Option } from "effect";
import {
  NO_FILE_DETAILS,
  needsFileDetails,
  uploadNodeFor,
  videoUploadNode,
} from "./chatUploadNodes";
import { readFileDetails } from "./fileDetails";

const MAX_CONCURRENT_UPLOADS = 3;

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

export interface ChatUploadClient {
  readonly upload: ChatFileUpload;
  readonly videoUpload: VideoUploadProvider;
}

const detailsFor = ({ kind, file }: ChatUploadSource) =>
  needsFileDetails(kind)
    ? Effect.runPromise(readFileDetails(file))
    : Promise.resolve(NO_FILE_DETAILS);

export class ChatUpload {
  readonly source: ChatUploadSource;
  #status = $state<ChatAttachmentStatus>("queued");
  #progress = $state<number | null>(null);
  #node = $state.raw<JSONContent | undefined>(undefined);
  #session = $state.raw<VideoUploadSession | undefined>(undefined);
  #posterUrl = $state<string | undefined>(undefined);
  #durationMs = $state<number | undefined>(undefined);
  #controller: AbortController | null = null;
  #stopped = false;
  #onSettled: () => void = () => undefined;

  constructor(source: ChatUploadSource, node?: JSONContent) {
    this.source = source;
    this.#durationMs = source.voice?.durationMs;
    if (node === undefined) return;

    this.#node = node;
    this.#status = "uploaded";
    this.#progress = 100;
  }

  get localId() {
    return this.source.localId;
  }

  get kind() {
    return this.source.kind;
  }

  get status() {
    const session = this.#session;

    return session === undefined ? this.#status : SESSION_STATUS[session.status];
  }

  get progress() {
    const session = this.#session;
    if (session === undefined) return this.#progress;

    return UNKNOWN_PROGRESS.has(session.status) ? null : session.progress;
  }

  get node() {
    return this.#node;
  }

  get durationMs() {
    return this.#durationMs;
  }

  get attachment(): ChatComposerAttachment {
    return {
      ...this.source,
      posterUrl: this.#posterUrl,
      durationMs: this.#durationMs,
      status: this.status,
      progress: this.progress,
      node: this.#node,
    };
  }

  own = (onSettled: () => void) => {
    this.#onSettled = onSettled;
  };

  start = (client: ChatUploadClient) => {
    if (this.#stopped || this.#status !== "queued" || this.#session !== undefined) return;

    this.#status = "uploading";
    this.#progress = null;
    if (this.kind === "video") void this.#uploadVideo(client);
    else void this.#uploadFile(client);
  };

  retry = () => {
    const session = this.#session;

    this.#stopped = false;
    if (this.#node !== undefined) {
      this.#status = "uploaded";
      return;
    }
    if (session !== undefined) {
      void session.retry();
      return;
    }

    this.#status = "queued";
    this.#progress = null;
  };

  abort = () => {
    this.#stopped = true;
    this.#controller?.abort();
    this.#session?.abort();
  };

  revoke = () => {
    if (this.source.previewUrl) URL.revokeObjectURL(this.source.previewUrl);
    if (this.#posterUrl) URL.revokeObjectURL(this.#posterUrl);
  };

  #settle(update: () => void) {
    if (this.#stopped) return;

    update();
    this.#onSettled();
  }

  async #uploadFile(client: ChatUploadClient) {
    const { file, fileName, mimeType, fileSize } = this.source;
    const controller = new AbortController();

    this.#controller = controller;

    try {
      const [{ id }, details] = await Promise.all([
        client.upload({
          file,
          abortSignal: controller.signal,
          onProgress: (progress) => {
            if (!controller.signal.aborted) this.#progress = progress;
          },
        }),
        detailsFor(this.source),
      ]);
      if (controller.signal.aborted) return;

      const node = uploadNodeFor(this.source, { id, fileName, mimeType, fileSize }, details);

      this.#settle(() => {
        this.#node = node;
        this.#status = "uploaded";
        this.#progress = 100;
      });
    } catch {
      if (controller.signal.aborted) return;

      this.#settle(() => {
        this.#status = "failed";
        this.#progress = null;
      });
    } finally {
      if (this.#controller === controller) this.#controller = null;
    }
  }

  async #uploadVideo(client: ChatUploadClient) {
    const { file, fileName, mimeType, fileSize, localId } = this.source;
    const { durationMs, aspectRatio, posterBlob } = await probeVideoFile(file);
    if (this.#stopped) return;

    const session = new VideoUploadSession({
      placeholderId: localId,
      file,
      provider: client.videoUpload,
      meta: {
        title: fileName,
        type: mimeType,
        size: fileSize,
        durationMs,
        aspectRatio,
        surface: "messages",
      },
      onDone: (attrs) =>
        this.#settle(() => {
          this.#session = undefined;
          this.#node = videoUploadNode(attrs);
          this.#status = "uploaded";
          this.#progress = 100;
        }),
      onCancelled: () =>
        this.#settle(() => {
          this.#session = undefined;
          this.#status = "failed";
        }),
    });

    this.#posterUrl = posterBlob === null ? undefined : URL.createObjectURL(posterBlob);
    this.#durationMs = durationMs ?? undefined;
    this.#session = session;
    await session.start();
  }
}

export const drainUploads = (uploads: ReadonlyArray<ChatUpload>, client: ChatUploadClient) => {
  const [files, videos] = Array.partition(uploads, ({ kind }) => kind === "video");
  const busy = Array.filter(files, ({ status }) => status === "uploading").length;
  const next = Array.filter(files, ({ status }) => status === "queued").slice(
    0,
    Math.max(0, MAX_CONCURRENT_UPLOADS - busy),
  );

  for (const upload of [...videos, ...next]) upload.start(client);
};

export const uploadNodes = (uploads: ReadonlyArray<ChatUpload>) =>
  Array.filterMap(uploads, ({ node }) => Option.fromNullable(node));
