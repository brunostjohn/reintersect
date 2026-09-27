<script module lang="ts">
  import type {
    UploadProviderContext,
    VideoUploadFailure,
    VideoUploadFailureCategory,
    VideoUploadProvider,
  } from "#svelte/nodes/file/uploadProviderContext.ts";
  import type {
    VideoUploadSessionOptions,
    VideoUploadStatus,
  } from "#svelte/nodes/video/upload/videoUploadSession.svelte.ts";
  import { VideoUploadSession } from "#svelte/nodes/video/upload/videoUploadSession.svelte.ts";

  export type VideoPlaceholderStoryMode =
    | Exclude<VideoUploadStatus, "done" | "cancelled">
    | "missing";

  interface StorySnapshot {
    status: Exclude<VideoPlaceholderStoryMode, "missing">;
    progress: number;
    failure: VideoUploadFailure | null;
  }

  class StoryVideoUploadSession extends VideoUploadSession {
    #status = $state<VideoUploadStatus>("creating");
    #progress = $state(0);
    #failure = $state<VideoUploadFailure | null>(null);

    constructor(options: VideoUploadSessionOptions, snapshot: StorySnapshot) {
      super(options);
      this.#status = snapshot.status;
      this.#progress = snapshot.progress;
      this.#failure = snapshot.failure;
    }

    override get status() {
      return this.#status;
    }

    override get progress() {
      return this.#progress;
    }

    override get failure() {
      return this.#failure;
    }

    override get active() {
      return false;
    }

    override start = () => {
      this.#status = "creating";
      this.#failure = null;
      return Promise.resolve();
    };

    override pause = () => {
      if (this.#status === "uploading" || this.#status === "offline") this.#status = "paused";
    };

    override resume = () => {
      if (this.#status === "paused") this.#status = "uploading";
    };

    override retry = () => this.start();

    override cancel = () => {
      this.#status = "cancelled";
    };

    override abort = () => {};
  }

  const pendingProvider: VideoUploadProvider = {
    create: () => new Promise(() => undefined),
    complete: () => new Promise(() => undefined),
    onFailed: () => {},
  };

  const PROGRESS_BY_MODE: Record<VideoPlaceholderStoryMode, number> = {
    creating: 0,
    uploading: 42,
    paused: 42,
    offline: 67,
    completing: 100,
    failed: 58,
    missing: 0,
  };

  const RETRYABLE_CATEGORIES: ReadonlySet<VideoUploadFailureCategory> = new Set([
    "network",
    "complete_failed",
    "unknown",
  ]);

  const PREVIEW_URL =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1280' height='720' viewBox='0 0 1280 720'%3E%3Crect width='1280' height='720' fill='%2327272a'/%3E%3Crect x='96' y='96' width='520' height='40' rx='8' fill='%233f3f46'/%3E%3Crect x='96' y='168' width='1088' height='456' rx='16' fill='%2318181b'/%3E%3Ccircle cx='1120' cy='116' r='36' fill='%2352525b'/%3E%3C/svg%3E";
</script>

<script lang="ts">
  import { Editor as TiptapEditor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { getAllContexts } from "svelte";
  import { FileHandler } from "#svelte/nodes/file/fileHandler.ts";
  import { UPLOAD_PROVIDER_CONTEXT_KEY } from "#svelte/nodes/file/uploadProviderContext.ts";
  import { VideoPlaceholder } from "#svelte/nodes/video/videoPlaceholderNode.ts";

  interface Props {
    mode: VideoPlaceholderStoryMode;
    failureCategory?: VideoUploadFailureCategory;
    withPreview?: boolean;
    aspectRatio?: string;
  }

  const {
    mode,
    failureCategory = "network",
    withPreview = true,
    aspectRatio = "16:9",
  }: Props = $props();

  const uploadProvider: UploadProviderContext = {
    uploadMutationOptions: {},
    downloadMutationOptions: {},
    downloadImageMutationOptions: {},
    copyLinkMutationOptions: {},
    videoUpload: pendingProvider,
  };

  const contexts = new Map(getAllContexts());
  contexts.set(UPLOAD_PROVIDER_CONTEXT_KEY, uploadProvider);

  const mountEditor = (element: HTMLDivElement) => {
    const placeholderId = `story-${mode}`;
    const meta = {
      title: "walkthrough.mp4",
      type: "video/mp4",
      size: 48_000_000,
      durationMs: 83_000,
      aspectRatio,
    };
    const editor = new TiptapEditor({
      element,
      extensions: [StarterKit, VideoPlaceholder.configure({ contexts }), FileHandler],
      content: { type: "doc", content: [{ type: "paragraph" }] },
    });

    if (mode !== "missing") {
      editor.storage.fileHandler.videoSessions.set(
        placeholderId,
        new StoryVideoUploadSession(
          {
            placeholderId,
            file: new File(["video"], meta.title, { type: meta.type }),
            provider: pendingProvider,
            meta: { ...meta, surface: "posts" },
            onDone: () => {},
            onCancelled: () => {},
          },
          {
            status: mode,
            progress: PROGRESS_BY_MODE[mode],
            failure:
              mode === "failed"
                ? {
                    failureCategory,
                    retryable: RETRYABLE_CATEGORIES.has(failureCategory),
                    sizeBucket: "lt_100mb",
                    surface: "posts",
                  }
                : null,
          },
        ),
      );
    }

    editor.commands.setVideoPlaceholder({
      id: placeholderId,
      ...meta,
      previewUrl: withPreview && mode !== "creating" ? PREVIEW_URL : "",
    });

    return () => editor.destroy();
  };
</script>

<div class="min-h-[240px] w-full max-w-2xl rounded-xl bg-background p-4">
  <div {@attach mountEditor}></div>
</div>
