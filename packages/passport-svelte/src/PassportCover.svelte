<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { PassportScene } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { formatMonthYear } from "#model/format.ts";
  import { fitWords } from "#stage/wordFit.ts";
  import ReadoutStrip from "#story/ReadoutStrip.svelte";
  import { PANEL_IN_MS, PANEL_OUT_MS, PANEL_RISE_PX } from "#story/timing.ts";

  interface Props {
    scene: PassportScene;
    shown: boolean;
    reducedMotion: boolean;
    panel?: Attachment<HTMLElement>;
    onExplore: () => void;
  }

  const { scene, shown, reducedMotion, panel, onExplore }: Props = $props();

  const readout = $derived([
    {
      key: "since",
      text: m.passport_readout_since({ date: formatMonthYear(scene.bearer.joinedAtMs) }),
    },
    { key: "circles", text: m.passport_readout_circles({ count: scene.readout.circles }) },
    { key: "people", text: m.passport_readout_people({ count: scene.readout.people }) },
    { key: "things", text: m.passport_readout_things({ count: scene.readout.things }) },
  ]);
</script>

<div
  class="cover"
  data-state={shown ? "in" : "out"}
  data-reduced={reducedMotion ? "" : undefined}
  inert={!shown}
  style:--cover-in="{PANEL_IN_MS}ms"
  style:--cover-out="{PANEL_OUT_MS}ms"
  style:--cover-rise="{PANEL_RISE_PX}px"
  {@attach panel}
>
  <h1
    class="name font-bold leading-[0.88] tracking-[-0.045em] [overflow-wrap:anywhere]"
    {@attach fitWords(scene.bearer.name)}
  >
    {scene.bearer.name}
  </h1>

  <ReadoutStrip>
    {#each readout as item (item.key)}
      <span>{item.text}</span>
    {/each}
  </ReadoutStrip>

  <button
    type="button"
    class="pointer-events-auto h-11 justify-self-start rounded-full bg-brand-600 px-6 text-[15px] font-semibold leading-none text-white transition-colors duration-[160ms] hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--passport-fg)]"
    onclick={onExplore}
  >
    {m.passport_cover_explore()}
  </button>
</div>

<style>
  .name {
    font-size: max(40px, min(clamp(72px, 9cqw, 136px), var(--word-fit, 136px)));
  }

  .cover {
    position: absolute;
    left: 20px;
    right: 20px;
    bottom: max(20px, env(safe-area-inset-bottom));
    display: grid;
    align-content: start;
    gap: 18px;
    pointer-events: none;
    transition:
      opacity var(--cover-in) cubic-bezier(0.23, 1, 0.32, 1),
      transform var(--cover-in) cubic-bezier(0.23, 1, 0.32, 1);
  }

  .cover[data-state="out"] {
    opacity: 0;
    transform: translateY(var(--cover-rise));
    transition-duration: var(--cover-out);
  }

  .cover[data-reduced] {
    transition: opacity 200ms ease;
  }

  .cover[data-reduced][data-state="out"] {
    transform: none;
  }

  @container (min-width: 720px) {
    .cover {
      left: clamp(24px, 4cqw, 56px);
      right: auto;
      top: 0;
      bottom: 0;
      width: min(440px, 34cqw);
      height: fit-content;
      margin-block: auto;
    }
  }
</style>
