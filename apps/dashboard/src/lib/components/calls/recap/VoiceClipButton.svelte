<script lang="ts">
  import type { VoiceClipLoader, VoiceClipSource } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Pause from "@lucide/svelte/icons/pause";
  import Play from "@lucide/svelte/icons/play";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { tick } from "svelte";

  type ClipPhase = "idle" | "loading" | "playing" | "paused" | "failed" | "none";

  interface Props {
    clipKey: string;
    number: number;
    load: VoiceClipLoader;
    preloaded?: VoiceClipSource;
    class?: string;
  }

  const { clipKey, number, load, preloaded, class: className }: Props = $props();

  const MS_PER_SECOND = 1000;

  let audio = $state<HTMLAudioElement>();
  let source = $state.raw<VoiceClipSource | null>(null);
  let phase = $state<ClipPhase>("idle");

  const label = $derived(
    phase === "playing"
      ? m.calls_recap_voice_pause_clip()
      : m.calls_recap_voice_play_clip({ number }),
  );
  const startMs = $derived(source?.kind === "range" ? source.startMs : 0);

  const play = async (element: HTMLAudioElement) => {
    try {
      if (element.ended || element.currentTime * MS_PER_SECOND < startMs)
        element.currentTime = startMs / MS_PER_SECOND;
      await element.play();
      phase = "playing";
    } catch {
      phase = "failed";
    }
  };

  const toggle = async () => {
    if (phase === "loading" || phase === "none") return;
    if (phase === "playing") return audio?.pause();

    if (source === null) {
      phase = "loading";

      const result = preloaded ?? (await load(clipKey).catch(() => null));

      if (result?.kind === "none") {
        phase = "none";
        return;
      }

      source = result;
      await tick();
    }

    if (source === null || audio === undefined) {
      phase = "failed";
      return;
    }

    await play(audio);
  };

  const reachedEnd = () => {
    if (source?.kind !== "range" || audio === undefined) return;
    if (audio.currentTime * MS_PER_SECOND < source.endMs) return;

    audio.pause();
    audio.currentTime = source.startMs / MS_PER_SECOND;
  };
</script>

<span class={cn("inline-flex items-center gap-2", className)}>
  <button
    type="button"
    class="grid size-7 shrink-0 place-items-center rounded-full border border-border text-foreground transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-disabled:cursor-default aria-disabled:text-muted-foreground aria-disabled:opacity-60 aria-disabled:hover:bg-transparent"
    aria-label={label}
    aria-busy={phase === "loading"}
    aria-disabled={phase === "none" || undefined}
    onclick={() => void toggle()}
  >
    {#if phase === "loading"}
      <LoaderCircle
        class="size-3.5 animate-spin text-muted-foreground motion-reduce:animate-none"
        aria-hidden="true"
      />
    {:else if phase === "playing"}
      <Pause class="size-3.5" aria-hidden="true" />
    {:else}
      <Play class="size-3.5 translate-x-px" aria-hidden="true" />
    {/if}
  </button>

  {#if phase === "failed"}
    <span class="text-xs text-muted-foreground" role="alert">
      {m.calls_recap_voice_clip_failed()}
    </span>
  {:else if phase === "none"}
    <span class="text-xs text-muted-foreground" role="status">
      {m.calls_recap_voice_no_clip()}
    </span>
  {/if}

  {#if source !== null}
    <!-- biome-ignore lint/a11y/useMediaCaption: the clip's words are the quotes listed beside it -->
    <audio
      bind:this={audio}
      src={source.url}
      preload="metadata"
      onpause={() => {
        if (phase === "playing") phase = "paused";
      }}
      onended={() => (phase = "paused")}
      ontimeupdate={reachedEnd}
    ></audio>
  {/if}
</span>
