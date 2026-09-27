<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { AudioWaveform } from "#lib/components/ui/file-preview/loaders/audio.js";
  import type {
    FilePreviewFile,
    FilePreviewSource,
  } from "#lib/components/ui/file-preview/types.js";
  import PauseIcon from "@lucide/svelte/icons/pause";
  import PlayIcon from "@lucide/svelte/icons/play";
  import { m } from "@reintersect/copy/messages";
  import { Effect } from "effect";
  import { untrack } from "svelte";
  import { Button } from "#lib/components/ui/button/index.js";
  import {
    getFilePreviewAnalytics,
    reportOpenedOnce,
  } from "#lib/components/ui/file-preview/analytics.js";
  import { formatFileSize } from "#lib/components/ui/file-preview/formatFileSize.js";
  import {
    AUTO_LOAD_MAX_BYTES,
    CLICK_LOAD_MAX_BYTES,
  } from "#lib/components/ui/file-preview/limits.js";
  import { decodeWaveform, mountWaveform } from "#lib/components/ui/file-preview/loaders/audio.js";
  import { loadBytes } from "#lib/components/ui/file-preview/loaders/byteCache.js";
  import { PreviewLoader } from "#lib/components/ui/file-preview/previewLoader.svelte.js";
  import { FileTypeIcon, FileTypeTag } from "#lib/components/ui/file-type-icon/index.js";
  import { cn } from "#lib/utils.js";

  interface Props {
    file: FilePreviewFile;
    live: boolean;
    source: FilePreviewSource;
    actions?: Snippet;
    class?: string;
  }

  const { file, live, source, actions, class: className }: Props = $props();

  const analytics = getFilePreviewAnalytics();

  const loader = new PreviewLoader<AudioWaveform>({
    key: untrack(() => `audio:${file.urls.inline}`),
    kind: "audio",
    size: () => file.size,
    maxAutoBytes: AUTO_LOAD_MAX_BYTES,
    live: () => live,
    source: untrack(() => source),
    peek: () => undefined,
    load: () =>
      loadBytes(file.urls, { maxBytes: CLICK_LOAD_MAX_BYTES }).pipe(
        Effect.flatMap(({ bytes }) => decodeWaveform(bytes)),
      ),
  });

  let audio = $state<HTMLAudioElement>();
  let paused = $state(true);
  let currentTime = $state(0);
  let mediaDuration = $state<number>();
  let waveformStatus = $state<"pending" | "ready" | "failed">("pending");

  const waveform = $derived(loader.state.status === "ready" ? loader.state.value : undefined);
  const totalTime = $derived(
    mediaDuration !== undefined && Number.isFinite(mediaDuration)
      ? mediaDuration
      : waveform?.duration,
  );
  const playbackLabel = $derived(
    paused
      ? m.ui_file_preview_audio_play({ fileName: file.fileName })
      : m.ui_file_preview_audio_pause({ fileName: file.fileName }),
  );

  const twoDigits = (value: number) => String(value).padStart(2, "0");

  const formatTime = (seconds: number | undefined) => {
    if (seconds === undefined || !Number.isFinite(seconds)) return "--:--";

    const whole = Math.floor(seconds);

    return `${twoDigits(Math.floor(whole / 60))}:${twoDigits(whole % 60)}`;
  };

  const togglePlayback = () => {
    const element = audio;
    if (!element) return;
    if (!element.paused) return element.pause();

    if (loader.state.status !== "ready") {
      reportOpenedOnce(`audio:play:${file.urls.inline}`, analytics, {
        event: "file_preview_opened",
        properties: { kind: "audio", source, trigger: "click" },
      });
    }

    Effect.runFork(Effect.tryPromise(() => element.play()).pipe(Effect.ignore));
  };

  const waveformAttachment: Attachment<HTMLElement> = (container) => {
    if (!(waveform && audio)) return;

    const mount = mountWaveform({
      container,
      media: audio,
      waveform,
      onready: () => {
        waveformStatus = "ready";
      },
      onfailure: () => {
        waveformStatus = "failed";
      },
    });

    return Effect.runCallback(
      Effect.scoped(Effect.andThen(mount, Effect.never)).pipe(
        Effect.catchTag("FilePreviewLibraryLoadError", () =>
          Effect.sync(() => {
            waveformStatus = "failed";
          }),
        ),
      ),
    );
  };
</script>

<div
  class={cn(
    "border-border/70 bg-muted/45 flex w-full max-w-md flex-col gap-1.5 rounded-xl border px-2.5 py-2",
    className,
  )}
  {@attach loader.viewport}
>
  <!-- biome-ignore lint/a11y/useMediaCaption: uploaded audio files carry no caption track -->
  <audio
    bind:this={audio}
    bind:paused
    bind:currentTime
    bind:duration={mediaDuration}
    preload="none"
    src={file.urls.inline}
  ></audio>

  <div class="flex items-center gap-2.5">
    <span class="bg-background/70 grid size-10 shrink-0 place-items-center rounded-lg">
      <FileTypeIcon fileName={file.fileName} mimeType={file.mimeType} size={20} />
    </span>
    <span class="flex min-w-0 flex-1 flex-col gap-px">
      <span class="flex min-w-0 items-center">
        <span class="truncate text-[13px] leading-[18px] font-medium" title={file.fileName}
          >{file.fileName}</span
        >
        <FileTypeTag fileName={file.fileName} mimeType={file.mimeType} class="ml-1.5" />
      </span>
      <span class="text-muted-foreground truncate text-[11px] leading-4">
        {formatFileSize(file.size)}
      </span>
    </span>
    {#if actions}
      <span class="flex shrink-0 items-center gap-1">{@render actions()}</span>
    {/if}
  </div>

  <div class="flex items-center gap-2.5">
    <Button
      size="icon"
      variant="secondary"
      class="size-9 shrink-0 rounded-full"
      aria-label={playbackLabel}
      onclick={togglePlayback}
    >
      {#if paused}
        <PlayIcon />
      {:else}
        <PauseIcon />
      {/if}
    </Button>
    <div class="relative h-12 min-w-0 flex-1">
      {#if waveformStatus !== "ready"}
        <span
          aria-hidden="true"
          class="bg-muted-foreground/30 pointer-events-none absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full"
        ></span>
      {/if}
      <div
        {@attach waveformAttachment}
        class={cn("h-12 w-full", waveformStatus === "failed" && "invisible")}
      ></div>
    </div>
    <span class="text-muted-foreground shrink-0 text-[11px] tabular-nums">
      {`${formatTime(currentTime)} / ${formatTime(totalTime)}`}
    </span>
  </div>
</div>
