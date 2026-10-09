<script lang="ts">
  import type { PassportVoice, SceneDecisionsChapter } from "#types.ts";
  import { m } from "@reintersect/copy/messages";
  import ChapterNumeral from "./ChapterNumeral.svelte";

  interface Props {
    chapter: SceneDecisionsChapter;
    elapsedMs: number;
    reducedMotion: boolean;
    voice: PassportVoice;
  }

  const { chapter, elapsedMs, reducedMotion, voice }: Props = $props();

  const stats = $derived([
    {
      key: "shaped",
      value: chapter.shaped,
      label: voice.decisionsShaped,
      swatch: "var(--passport-yours)",
    },
    {
      key: "owned",
      value: chapter.owned,
      label: voice.decisionsOwned,
      swatch: "var(--passport-soft)",
    },
    {
      key: "kept",
      value: chapter.kept,
      label: voice.decisionsKept,
      swatch: "var(--passport-grey)",
    },
  ]);
</script>

<h2
  class="text-balance text-[clamp(26px,2.6cqw,38px)] font-[650] leading-[1.08] tracking-[-0.025em]"
>
  {m.passport_chapter_decisions_title()}
</h2>

<div class="grid gap-2.5 @[720px]:gap-[18px]">
  {#each stats as stat (stat.key)}
    <ChapterNumeral
      size="stat"
      value={stat.value}
      label={stat.label}
      swatch={stat.swatch}
      {elapsedMs}
      {reducedMotion}
    />
  {/each}
</div>
