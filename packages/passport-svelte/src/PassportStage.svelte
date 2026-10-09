<script lang="ts">
  import type { StorySegmentKind } from "#story/types.ts";
  import type {
    PassportCapture,
    PassportScene,
    PassportStorySource,
    PassportTheme,
    PassportVariant,
    StoryMode,
  } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { mode } from "mode-watcher";
  import { untrack } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import MapControls from "#map/MapControls.svelte";
  import MapFocusCard from "#map/MapFocusCard.svelte";
  import { formatMonthYear } from "#model/format.ts";
  import { hidePeople, publicScene } from "#model/scene.ts";
  import { LABEL_FONT_FAMILY, MONO_FONT_FAMILY, PASSPORT_THEMES } from "#render/theme.ts";
  import { PassportStageController } from "#stage/stageController.ts";
  import ChaptersOverlay from "#story/ChaptersOverlay.svelte";
  import SegmentProgress from "#story/SegmentProgress.svelte";
  import PassportChrome from "./PassportChrome.svelte";
  import PassportCover from "./PassportCover.svelte";
  import { passportVoice } from "./voice";

  interface Props {
    scene: PassportScene;
    source: PassportStorySource;
    variant?: PassportVariant;
    showPeople?: boolean;
    capture?: PassportCapture;
    reducedMotion?: boolean;
    initialMode?: StoryMode;
    theme?: PassportTheme;
    onShare?: () => void;
    onClose: () => void;
  }

  const {
    scene,
    source,
    variant = "app",
    showPeople = true,
    capture = () => undefined,
    reducedMotion,
    initialMode = "story",
    theme,
    onShare,
    onClose,
  }: Props = $props();

  const id = $props.id();
  const storyInstructionsId = `${id}-story`;
  const mapInstructionsId = `${id}-map`;

  const voice = $derived(passportVoice(variant, scene.bearer.firstName));
  const titles = $derived<Readonly<Record<StorySegmentKind, string>>>({
    time_lapse: voice.timelapseTitle,
    people: voice.peopleTitle,
    territory: voice.territoryTitle,
    decisions: m.passport_chapter_decisions_title(),
  });
  const reduced = $derived(reducedMotion ?? prefersReducedMotion.current);
  const activeTheme = $derived(theme ?? mode.current ?? "light");
  const palette = $derived(PASSPORT_THEMES[activeTheme]);
  const stage = untrack(() => {
    const shown = showPeople ? scene : hidePeople(scene);

    return new PassportStageController({
      scene: variant === "public" ? publicScene(shown, { showPeople }) : shown,
      countLine: voice.countLine,
      source,
      capture,
      initialMode,
      reducedMotion: () => reduced,
      theme: () => activeTheme,
    });
  });
  const { story } = stage;
  const posterLabel = $derived(voice.posterLabel(formatMonthYear(stage.scene.bearer.joinedAtMs)));

  const kind = $derived(story.segment?.kind ?? null);
  const inMap = $derived(stage.mode === "map" && stage.mapReady);
  const announcement = $derived.by(() => {
    if (kind === null) return "";
    if (story.paused) return m.passport_story_paused();

    return titles[kind];
  });

  let surface = $state<HTMLElement | null>(null);

  const clearFocus = () => {
    stage.map.clearFocus();
    surface?.focus({ preventScroll: true });
  };

  const escapeMap = () => {
    if (stage.map.focus.index === null) {
      stage.back();
      return;
    }

    clearFocus();
  };

  const onWindowKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || stage.mode === "story") return;

    event.preventDefault();

    if (stage.mode === "map") {
      escapeMap();
      return;
    }

    onClose();
  };

  $effect(() => {
    void activeTheme;

    stage.redraw();
  });
</script>

<svelte:window onkeydown={onWindowKey} />

<div
  class="fixed inset-0 h-dvh overflow-hidden @container"
  class:dark={activeTheme === "dark"}
  style:background-color={palette.ground}
  style:color={palette.fg}
  style:font-family="var(--passport-sans)"
  style:--passport-sans={LABEL_FONT_FAMILY}
  style:--passport-mono={MONO_FONT_FAMILY}
  style:--passport-fg={palette.fg}
  style:--passport-secondary={palette.secondary}
  style:--passport-yours={palette.yours}
  style:--passport-yours-text={palette.yoursText}
  style:--passport-soft={palette.soft}
  style:--passport-grey={palette.grey}
>
  <div class="absolute inset-0" role="img" aria-label={posterLabel}>
    <canvas class="block size-full" {@attach stage.canvas}></canvas>
  </div>

  {#if kind !== null}
    <div
      class="absolute inset-0 touch-manipulation select-none outline-none [-webkit-touch-callout:none]"
      role="application"
      tabindex="-1"
      aria-label={voice.storyLabel}
      aria-describedby={storyInstructionsId}
      {@attach story.attach}
    ></div>
  {/if}

  {#if inMap}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      bind:this={surface}
      class="absolute inset-0 outline-none"
      role="application"
      tabindex="0"
      aria-roledescription={m.passport_map_roledescription()}
      aria-label={voice.mapLabel}
      aria-describedby={mapInstructionsId}
      {@attach stage.map.surface}
      {@attach (node) => node.focus({ preventScroll: true })}
    ></div>
  {/if}

  <ChaptersOverlay
    scene={stage.scene}
    {kind}
    elapsedMs={story.elapsedMs}
    readout={story.readout}
    weekStartMs={story.weekStartMs}
    reducedMotion={reduced}
    panel={stage.mode === "story" ? stage.panel : undefined}
    {voice}
  />

  <PassportCover
    scene={stage.scene}
    shown={stage.mode === "cover" && stage.coverShown}
    reducedMotion={reduced}
    panel={stage.mode === "cover" ? stage.panel : undefined}
    onExplore={stage.explore}
  />

  {#if inMap}
    <div class="contents font-sans">
      {#if variant === "app"}
        <MapFocusCard
          scene={stage.scene}
          index={stage.map.focus.index}
          reducedMotion={reduced}
          onClear={clearFocus}
          onSelect={(index) => stage.map.focusNode(index, "card")}
        />
      {/if}

      <MapControls
        canZoomIn={stage.map.canZoomIn}
        canZoomOut={stage.map.canZoomOut}
        canFit={stage.map.canFit}
        onZoomIn={() => stage.map.zoomIn()}
        onZoomOut={() => stage.map.zoomOut()}
        onFit={() => stage.map.showAll()}
      />
    </div>

    <p id={mapInstructionsId} class="sr-only">{m.passport_map_instructions()}</p>
    <p class="sr-only" aria-live="polite">{stage.map.announcement}</p>
  {/if}

  <PassportChrome
    mode={stage.mode}
    paused={story.paused}
    reducedMotion={reduced}
    closeLabel={voice.close}
    {onClose}
    onSkip={story.skip}
    onTogglePause={story.togglePause}
    onBack={stage.back}
    {onShare}
  >
    {#snippet progress()}
      <SegmentProgress
        count={story.segments.length}
        index={story.index}
        progress={story.progress}
      />
    {/snippet}
  </PassportChrome>

  {#if kind !== null}
    <p id={storyInstructionsId} class="sr-only">{m.passport_story_instructions()}</p>
  {/if}
  <p class="sr-only" aria-live="polite">{announcement}</p>
</div>
