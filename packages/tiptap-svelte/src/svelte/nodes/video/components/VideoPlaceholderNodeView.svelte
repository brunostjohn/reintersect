<script lang="ts" module>
  const processingPosters = new Map<string, string>();

  export const takeVideoProcessingPoster = (fileUploadId: string) => {
    const previewUrl = processingPosters.get(fileUploadId) ?? null;
    processingPosters.delete(fileUploadId);

    return previewUrl;
  };
</script>

<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import type { VideoUploadFailureCategory } from "#svelte/nodes/file/uploadProviderContext.ts";
  import { Pause, Play, X } from "@lucide/svelte/icons";
  import { m } from "@reintersect/copy/messages";
  import {
    parseAspectRatio,
    VIDEO_MAX_HEIGHT,
    VIDEO_MAX_WIDTH,
  } from "@reintersect/tiptap/isomorphic";
  import Button from "@reintersect/ui/components/Button";
  import Shimmer from "@reintersect/ui/components/Shimmer";
  import { getContext, onMount, untrack } from "svelte";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import {
    UPLOAD_PROVIDER_CONTEXT_KEY,
    type UploadProviderContext,
  } from "#svelte/nodes/file/uploadProviderContext.ts";
  import { VideoUploadSession } from "#svelte/nodes/video/upload/videoUploadSession.svelte.ts";
  import { invariant } from "#svelte/utils.ts";

  interface VideoPlaceholderAttributes {
    id: string;
    title: string;
    type: string;
    size: number;
    durationMs: number | null;
    aspectRatio: string | null;
    previewUrl: string;
  }

  const { node, selected, editor }: NodeViewProps = $props();

  const attrs = $derived(node.attrs as VideoPlaceholderAttributes);
  const ratio = $derived(parseAspectRatio(attrs.aspectRatio));

  const uploadProvider = getContext<UploadProviderContext | undefined>(UPLOAD_PROVIDER_CONTEXT_KEY);
  invariant(uploadProvider, "Upload provider context not found");

  const WORKING_LABELS = {
    creating: m.video_upload_starting(),
    completing: m.video_upload_finishing(),
  } as const;

  const REJECTED_CATEGORIES: ReadonlySet<VideoUploadFailureCategory> = new Set([
    "create_rejected",
    "upload_rejected",
  ]);

  const OVERLAY_BUTTON_CLASS = "h-8 px-3 text-[13px] max-md:h-11";
  const CONTROL_BUTTON_CLASS =
    "size-8 rounded-full bg-background/70 text-foreground backdrop-blur-sm hover:bg-background max-md:size-11";

  let session = $state.raw<VideoUploadSession | null>(null);

  const status = $derived(session?.status ?? "missing");
  const percent = $derived(Math.floor(session?.progress ?? 0));
  const failure = $derived(session?.failure ?? null);
  const rejected = $derived(failure !== null && REJECTED_CATEGORIES.has(failure.failureCategory));
  const inFlight = $derived(
    status === "uploading" ||
      status === "paused" ||
      status === "offline" ||
      status === "completing",
  );
  const active = $derived(inFlight || status === "creating");
  const overPoster = $derived(attrs.previewUrl !== "");

  const acquireSession = ({
    id,
    title,
    type,
    size,
    durationMs,
    aspectRatio,
    previewUrl,
  }: VideoPlaceholderAttributes) => {
    const { pendingFiles, videoSessions } = editor.storage.fileHandler;
    const existing = videoSessions.get(id);
    if (existing) return existing;

    const file = pendingFiles.get(id);
    if (!(file && editor.isEditable)) return null;

    const release = () => {
      pendingFiles.delete(id);
      videoSessions.delete(id);
    };
    const created = new VideoUploadSession({
      placeholderId: id,
      file,
      provider: uploadProvider.videoUpload,
      meta: {
        title,
        type,
        size,
        durationMs,
        aspectRatio,
        surface: editor.storage.fileHandler.surface,
      },
      onDone: (videoAttrs) => {
        release();
        if (previewUrl !== "") processingPosters.set(videoAttrs.id, previewUrl);
        editor.commands.replaceVideoPlaceholder(id, videoAttrs);
      },
      onCancelled: () => {
        release();
        editor.commands.deleteVideoPlaceholder(id);
      },
    });

    videoSessions.set(id, created);
    void created.start();
    return created;
  };

  const remove = () => editor.commands.deleteVideoPlaceholder(attrs.id);

  onMount(() => {
    session = acquireSession(untrack(() => attrs));
  });
</script>

<NodeViewWrapper class="py-2" data-drag-handle="">
  <div
    contenteditable="false"
    class={[
      "group/video-placeholder relative mx-auto overflow-hidden rounded-xl border border-border/70 bg-muted",
      selected && "ring-2 ring-ring ring-offset-2 ring-offset-background",
    ]}
    style:--ar={ratio}
    style:aspect-ratio="var(--ar)"
    style:width={`min(100%, calc(${VIDEO_MAX_HEIGHT}px * var(--ar)))`}
    style:max-width={`${VIDEO_MAX_WIDTH}px`}
  >
    {#if overPoster}
      <img
        src={attrs.previewUrl}
        alt={attrs.title}
        draggable="false"
        class="absolute inset-0 size-full object-cover"
      >
    {/if}

    {#if status !== "uploading"}
      <div
        role="status"
        class={[
          "absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-[13px] leading-5",
          overPoster ? "bg-background/70 text-foreground" : "text-muted-foreground",
        ]}
      >
        {#if status === "creating" || status === "completing"}
          <Shimmer as="span">{WORKING_LABELS[status]}</Shimmer>
        {:else if status === "paused"}
          <span>{m.video_upload_paused()}</span>
        {:else if status === "offline"}
          <span>{m.video_upload_waiting_for_connection()}</span>
        {:else if status === "failed"}
          <span>{rejected ? m.video_upload_rejected() : m.video_upload_failed()}</span>
          <div class="flex items-center gap-1">
            {#if failure?.retryable}
              <Button
                variant="ghost"
                size="sm"
                class={OVERLAY_BUTTON_CLASS}
                onclick={() => session?.retry()}
              >
                {m.common_actions_retry()}
              </Button>
            {/if}
            <Button variant="ghost" size="sm" class={OVERLAY_BUTTON_CLASS} onclick={remove}>
              {m.common_actions_remove()}
            </Button>
          </div>
        {:else if status === "missing"}
          <span>{m.video_upload_cancelled()}</span>
          {#if editor.isEditable}
            <Button variant="ghost" size="sm" class={OVERLAY_BUTTON_CLASS} onclick={remove}>
              {m.common_actions_remove()}
            </Button>
          {/if}
        {/if}
      </div>
    {/if}

    {#if inFlight}
      <div
        role="progressbar"
        aria-label={m.video_upload_progress()}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        class="absolute inset-x-0 bottom-0 h-0.5"
      >
        <div
          class="h-full bg-foreground/80 transition-[width] duration-200 motion-reduce:transition-none"
          style:width={`${percent}%`}
        ></div>
      </div>
      <span
        class="absolute bottom-2 right-2 rounded-full bg-background/70 px-1.5 text-[11px] font-medium leading-4 tabular-nums text-foreground backdrop-blur-sm"
      >
        {percent}%
      </span>
    {/if}

    {#if active && session}
      <div
        class="absolute right-2 top-2 flex items-center gap-1 transition-opacity motion-reduce:transition-none [@media(hover:hover)]:md:opacity-0 md:group-focus-within/video-placeholder:opacity-100 md:group-hover/video-placeholder:opacity-100"
      >
        {#if status === "paused"}
          <Button
            variant="ghost"
            size="icon"
            class={CONTROL_BUTTON_CLASS}
            aria-label={m.video_upload_resume()}
            onclick={session.resume}
          >
            <Play class="size-4" />
          </Button>
        {:else if status === "uploading" || status === "offline"}
          <Button
            variant="ghost"
            size="icon"
            class={CONTROL_BUTTON_CLASS}
            aria-label={m.video_upload_pause()}
            onclick={session.pause}
          >
            <Pause class="size-4" />
          </Button>
        {/if}
        <Button
          variant="ghost"
          size="icon"
          class={CONTROL_BUTTON_CLASS}
          aria-label={m.video_upload_cancel()}
          onclick={session.cancel}
        >
          <X class="size-4" />
        </Button>
      </div>
    {/if}
  </div>
</NodeViewWrapper>
