import type { UpChunk } from "@mux/upchunk";
import type { VideoAttrs } from "@reintersect/tiptap/isomorphic";
import type {
  VideoUploadCreateFailure,
  VideoUploadFailure,
  VideoUploadFailureCategory,
  VideoUploadProvider,
  VideoUploadSizeBucket,
  VideoUploadSurface,
} from "#svelte/nodes/file/uploadProviderContext.ts";
import { Effect, Either, Schedule } from "effect";

export type VideoUploadStatus =
  | "creating"
  | "uploading"
  | "paused"
  | "offline"
  | "completing"
  | "done"
  | "failed"
  | "cancelled";

export interface VideoUploadMeta extends Omit<VideoAttrs, "id"> {
  surface: VideoUploadSurface;
}

export interface VideoUploadSessionOptions {
  placeholderId: string;
  file: File;
  provider: VideoUploadProvider;
  onDone: (attrs: VideoAttrs) => void;
  onCancelled: () => void;
  meta: VideoUploadMeta;
}

interface UploadAttempt {
  controller: AbortController;
  upload: UpChunk | null;
}

interface ListenOptions {
  attempt: UploadAttempt;
  upload: UpChunk;
  fileUploadId: string;
}

interface FailureDetail {
  failureCategory: VideoUploadFailureCategory;
  retryable: boolean;
}

const MEGABYTE = 1024 * 1024;
const COMPLETE_MAX_ATTEMPTS = 5;
const TERMINAL_STATUSES: ReadonlySet<VideoUploadStatus> = new Set(["done", "failed", "cancelled"]);

const completeRetrySchedule = Schedule.exponential("1 second").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(COMPLETE_MAX_ATTEMPTS - 1)),
);

const sizeBucketOf = (size: number): VideoUploadSizeBucket => {
  if (size < 100 * MEGABYTE) return "lt_100mb";
  if (size < 500 * MEGABYTE) return "lt_500mb";
  if (size < 1024 * MEGABYTE) return "lt_1gb";
  return "lt_2gb";
};

const NETWORK_FAILURE: FailureDetail = { failureCategory: "network", retryable: true };

const CREATE_FAILURES: Record<VideoUploadCreateFailure, FailureDetail> = {
  rejected: { failureCategory: "create_rejected", retryable: false },
  network: NETWORK_FAILURE,
};

const uploadErrorDetail = (event: CustomEvent): FailureDetail => {
  const statusCode: unknown = event.detail?.response?.statusCode;
  const rejected = typeof statusCode === "number" && statusCode >= 400 && statusCode < 500;

  return rejected ? { failureCategory: "upload_rejected", retryable: false } : NETWORK_FAILURE;
};

export class VideoUploadSession {
  readonly placeholderId: string;
  readonly #file: File;
  readonly #provider: VideoUploadProvider;
  readonly #onDone: (attrs: VideoAttrs) => void;
  readonly #onCancelled: () => void;
  readonly #attrs: Omit<VideoAttrs, "id">;
  readonly #surface: VideoUploadSurface;
  #attempt: UploadAttempt | null = null;
  #status = $state<VideoUploadStatus>("creating");
  #progress = $state(0);
  #failure = $state<VideoUploadFailure | null>(null);
  #fileUploadId = $state<string | null>(null);

  constructor({
    placeholderId,
    file,
    provider,
    onDone,
    onCancelled,
    meta: { surface, ...attrs },
  }: VideoUploadSessionOptions) {
    this.placeholderId = placeholderId;
    this.#file = file;
    this.#provider = provider;
    this.#onDone = onDone;
    this.#onCancelled = onCancelled;
    this.#attrs = attrs;
    this.#surface = surface;
  }

  get status() {
    return this.#status;
  }

  get progress() {
    return this.#progress;
  }

  get failure() {
    return this.#failure;
  }

  get fileUploadId() {
    return this.#fileUploadId;
  }

  get active() {
    return !TERMINAL_STATUSES.has(this.#status);
  }

  start = async () => {
    this.#stopAttempt();

    const attempt: UploadAttempt = { controller: new AbortController(), upload: null };
    this.#attempt = attempt;
    this.#status = "creating";
    this.#progress = 0;
    this.#failure = null;
    this.#fileUploadId = null;

    try {
      const created = await this.#provider.create(
        { fileName: this.#file.name, mimeType: this.#file.type, fileSize: this.#file.size },
        attempt.controller.signal,
      );

      if (!this.#isCurrent(attempt)) return;
      if (Either.isLeft(created)) return this.#fail(CREATE_FAILURES[created.left]);

      const target = created.right;
      this.#fileUploadId = target.fileUploadId;
      const { createUpload } = await import("@mux/upchunk");
      if (!this.#isCurrent(attempt)) return;

      const upload = createUpload({
        endpoint: target.uploadUrl,
        file: this.#file,
        dynamicChunkSize: true,
      });
      attempt.upload = upload;
      this.#status = upload.offline ? "offline" : "uploading";
      this.#listen({ attempt, upload, fileUploadId: target.fileUploadId });
    } catch {
      if (this.#isCurrent(attempt)) this.#fail(NETWORK_FAILURE);
    }
  };

  pause = () => {
    if (this.#status !== "uploading" && this.#status !== "offline") return;

    this.#attempt?.upload?.pause();
    this.#status = "paused";
  };

  resume = () => {
    if (this.#status !== "paused") return;

    const upload = this.#attempt?.upload;
    upload?.resume();
    this.#status = upload?.offline ? "offline" : "uploading";
  };

  retry = () => this.start();

  cancel = () => {
    if (this.#status === "done" || this.#status === "cancelled") return;

    this.abort();
    this.#onCancelled();
  };

  abort = () => {
    if (!this.active) return;

    this.#stopAttempt();
    this.#status = "cancelled";
  };

  #listen({ attempt, upload, fileUploadId }: ListenOptions) {
    upload.on("progress", (event) => {
      if (this.#isCurrent(attempt)) this.#progress = Math.min(100, Number(event.detail) || 0);
    });
    upload.on("offline", () => {
      if (this.#isCurrent(attempt) && this.#status === "uploading") this.#status = "offline";
    });
    upload.on("online", () => {
      if (this.#isCurrent(attempt) && this.#status === "offline") this.#status = "uploading";
    });
    upload.on("error", (event) => {
      if (this.#isCurrent(attempt)) this.#fail(uploadErrorDetail(event));
    });
    upload.on("success", () => {
      if (this.#isCurrent(attempt)) void this.#complete(attempt, fileUploadId);
    });
  }

  async #complete(attempt: UploadAttempt, fileUploadId: string) {
    this.#status = "completing";
    this.#progress = 100;

    const completion = Effect.tryPromise({
      try: () => this.#provider.complete(fileUploadId, attempt.controller.signal),
      catch: () => "network" as const,
    }).pipe(
      Effect.flatten,
      Effect.retry({
        schedule: completeRetrySchedule,
        while: (reason) => reason === "not_received",
      }),
      Effect.as(true),
      Effect.orElseSucceed(() => false),
    );
    const completed = await Effect.runPromise(completion, {
      signal: attempt.controller.signal,
    }).catch(() => false);

    if (!this.#isCurrent(attempt)) return;
    if (!completed) return this.#fail({ failureCategory: "complete_failed", retryable: true });

    this.#status = "done";
    this.#attempt = null;
    this.#onDone({ id: fileUploadId, ...this.#attrs });
  }

  #fail({ failureCategory, retryable }: FailureDetail) {
    const failure: VideoUploadFailure = {
      failureCategory,
      retryable,
      sizeBucket: sizeBucketOf(this.#file.size),
      surface: this.#surface,
    };

    this.#stopAttempt();
    this.#status = "failed";
    this.#failure = failure;
    this.#provider.onFailed(failure);
  }

  #stopAttempt() {
    this.#attempt?.upload?.abort();
    this.#attempt?.controller.abort();
    this.#attempt = null;
  }

  #isCurrent(attempt: UploadAttempt) {
    return this.#attempt === attempt && !attempt.controller.signal.aborted;
  }
}
