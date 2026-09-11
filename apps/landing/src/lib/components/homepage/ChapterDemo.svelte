<script lang="ts">
  import type { ChapterCoordinator, ChapterDefinition, ChapterPlayback } from "./types";
  import { onMount, untrack } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import ChapterBeatRail from "./ChapterBeatRail.svelte";
  import { getChapterDuration } from "./chapter-timeline";
  import DitherField from "./DitherField.svelte";
  import { captureChapterReplayed } from "./feature-analytics";
  import ProductScene from "./ProductScene.svelte";

  interface Props {
    chapter: ChapterDefinition;
    coordinator: ChapterCoordinator | undefined;
    suspended: boolean;
  }

  const { chapter, coordinator, suspended }: Props = $props();

  let element = $state<HTMLDivElement>();
  let figure = $state<HTMLElement>();
  let mounted = $state(false);
  let active = $state(false);
  let completed = $state(false);
  let reducedMotion = $state(false);
  let unavailable = $state(false);
  let elapsedMs = $state(0);
  let durationMs = $state(getChapterDuration(untrack(() => chapter.id)));
  let factory = $state<typeof import("./chapter-playback").createChapterPlayback>();
  const runtime = {
    playback: undefined as ChapterPlayback | undefined,
    durationMs: 0,
    loading: false,
    disposed: false,
  };
  const playing = $derived(active && !completed && !reducedMotion && !unavailable);
  const status = $derived.by(() => {
    if (completed) return "Finished";
    if (elapsedMs > 0 && !playing) return "Paused";
    if (playing) return "Playing";
    return "Ready";
  });
  const replay = () => {
    const { playback } = runtime;
    if (!(completed && playback)) return;

    figure?.focus({ preventScroll: true });
    playback.restart();
    elapsedMs = 0;
    completed = false;
    coordinator?.replay(chapter.id);
    captureChapterReplayed({ chapter_id: chapter.id });
  };

  onMount(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => {
      reducedMotion = media.matches;
    };
    updateMotion();
    mounted = true;
    media.addEventListener("change", updateMotion);

    return () => {
      runtime.disposed = true;
      runtime.playback?.destroy();
      media.removeEventListener("change", updateMotion);
    };
  });

  $effect(() => {
    if (!(element && coordinator) || reducedMotion || unavailable) return;

    const unregister = coordinator.register({
      id: chapter.id,
      element,
      onReset: () => {
        runtime.playback?.restart();
        elapsedMs = 0;
        completed = false;
      },
      onActive: (value) => {
        active = value;
      },
    });
    coordinator.update(
      chapter.id,
      untrack(() => ({ manualPaused: false, completed })),
    );
    return unregister;
  });

  $effect(() => {
    coordinator?.update(chapter.id, { manualPaused: false, completed });
  });

  $effect(() => {
    if (!(mounted && playing)) {
      runtime.playback?.pause();
      return;
    }
    if (!factory) {
      if (runtime.loading) return;

      runtime.loading = true;
      void import("./chapter-playback").then(
        (module) => {
          runtime.loading = false;
          if (!(runtime.disposed || reducedMotion)) factory = module.createChapterPlayback;
        },
        (error) => {
          runtime.loading = false;
          if (runtime.disposed) return;

          unavailable = true;
          console.error("Product demonstration could not load", error);
        },
      );
      return;
    }
    if (!runtime.playback || runtime.durationMs !== durationMs) {
      runtime.playback?.destroy();
      runtime.durationMs = durationMs;
      runtime.playback = factory({
        durationMs,
        elapsedMs: untrack(() => elapsedMs),
        onUpdate: (value) => {
          elapsedMs = value;
        },
        onComplete: () => {
          completed = true;
        },
      });
    }
    runtime.playback.play();
  });
</script>

<figure
  class="chapter-demo"
  data-chapter-demo={chapter.id}
  data-playback={status.toLowerCase()}
  data-elapsed-ms={Math.round(elapsedMs)}
  data-duration-ms={durationMs}
  bind:this={figure}
  tabindex="-1"
>
  <DitherField
    preset={chapter.id}
    class="chapter-demo-field"
    avoid=".chapter-copy, .chapter-features"
    lit={elapsedMs > 0}
    {suspended}
  />
  <div class="chapter-demo-frame" bind:this={element}>
    <ProductScene
      chapter={chapter.id}
      {elapsedMs}
      active={playing}
      reducedMotion={reducedMotion || unavailable}
      onSceneChange={({ durationMs: sceneDuration }) => {
        durationMs = sceneDuration;
      }}
    />
  </div>

  <ChapterBeatRail chapter={chapter.id} {elapsedMs} settled={reducedMotion || unavailable} />

  {#if completed && !(reducedMotion || unavailable)}
    <button
      type="button"
      class="chapter-demo-replay"
      data-chapter-replay={chapter.id}
      aria-label={`Replay the ${chapter.label} demonstration`}
      onclick={replay}
    >
      <Icon id="rotate-ccw" size={14} aria-hidden="true" />
      Replay
    </button>
  {/if}

  <figcaption class="sr-only">{chapter.description}</figcaption>
</figure>
