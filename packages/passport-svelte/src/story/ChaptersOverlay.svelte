<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { PassportScene, PassportVoice, SceneReadout } from "#types.ts";
  import type { StorySegmentKind } from "./types";
  import { EASE_OUT } from "#render/map/curves.ts";
  import { passportVoice } from "#voice.ts";
  import ChapterDecisions from "./ChapterDecisions.svelte";
  import ChapterPeople from "./ChapterPeople.svelte";
  import ChapterTerritory from "./ChapterTerritory.svelte";
  import ChapterTimelapse from "./ChapterTimelapse.svelte";
  import { PANEL_IN_MS, PANEL_OUT_MS, PANEL_RISE_PX, STORY_PEOPLE_LISTED } from "./timing";

  interface Props {
    scene: PassportScene;
    kind: StorySegmentKind | null;
    elapsedMs: number;
    readout: SceneReadout;
    weekStartMs: number;
    reducedMotion: boolean;
    panel?: Attachment<HTMLElement>;
    voice?: PassportVoice;
  }

  interface Motion {
    readonly delay: number;
    readonly duration: number;
  }

  const {
    scene,
    kind,
    elapsedMs,
    readout,
    weekStartMs,
    reducedMotion,
    panel,
    voice = passportVoice("app", ""),
  }: Props = $props();

  const REDUCED_FADE_MS = 200;

  const { people, territory, decisions } = $derived(scene.chapters);

  const slide = (motion: Motion) =>
    reducedMotion
      ? { ...motion, css: (t: number) => `opacity: ${t}` }
      : {
          ...motion,
          easing: EASE_OUT,
          css: (t: number, u: number) =>
            `opacity: ${t}; transform: translateY(${u * PANEL_RISE_PX}px)`,
        };

  const enter = (_node: Element) =>
    slide({ delay: PANEL_OUT_MS, duration: reducedMotion ? REDUCED_FADE_MS : PANEL_IN_MS });

  const leave = (_node: Element) => slide({ delay: 0, duration: PANEL_OUT_MS });
</script>

<div class="panel" {@attach panel}>
  {#key kind}
    <div class="chapter" in:enter out:leave>
      {#if kind === "time_lapse"}
        <ChapterTimelapse sinceMs={scene.bearer.joinedAtMs} {readout} {weekStartMs} {voice} />
      {:else if kind === "people" && people !== null}
        <ChapterPeople
          people={people.people.slice(0, STORY_PEOPLE_LISTED)}
          {elapsedMs}
          {reducedMotion}
          {voice}
        />
      {:else if kind === "territory" && territory !== null}
        <ChapterTerritory {scene} ids={territory.ids} {elapsedMs} {reducedMotion} {voice} />
      {:else if kind === "decisions" && decisions !== null}
        <ChapterDecisions chapter={decisions} {elapsedMs} {reducedMotion} {voice} />
      {/if}
    </div>
  {/key}
</div>

<style>
  .panel {
    position: absolute;
    left: 20px;
    right: 20px;
    bottom: max(20px, env(safe-area-inset-bottom));
    display: grid;
    pointer-events: none;
  }

  .chapter {
    grid-area: 1 / 1;
    align-self: end;
    display: grid;
    align-content: start;
    gap: 14px;
    min-width: 0;
  }

  @container (min-width: 720px) {
    .panel {
      left: clamp(24px, 4cqw, 56px);
      right: auto;
      top: 0;
      bottom: 0;
      width: min(380px, 31cqw);
      height: fit-content;
      margin-block: auto;
    }

    .chapter {
      align-self: center;
      gap: 20px;
    }
  }
</style>
