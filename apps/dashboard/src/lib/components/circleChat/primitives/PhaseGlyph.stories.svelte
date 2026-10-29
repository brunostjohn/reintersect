<script module lang="ts">
  import { LOOP_PHASES } from "@reintersect/effect/schema";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PrimitiveStoryFrame, { type StoryTheme } from "./PrimitiveStoryFrame.svelte";
  import { phaseLabel } from "./statusLabel";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Primitives/Phase glyph",
    component: PhaseGlyph,
    parameters: { layout: "fullscreen" },
  });

  const SIZES = ["size-3", "size-3.5", "size-4"];
</script>

{#snippet sheet(theme: StoryTheme | undefined)}
  <PrimitiveStoryFrame {theme} class="px-4">
    <div class="flex flex-col gap-2">
      {#each LOOP_PHASES as phase (phase)}
        <span class="flex items-center gap-3 text-[13px] text-muted-foreground">
          {#each SIZES as size (size)}
            <PhaseGlyph {phase} class={size} />
          {/each}
          {phaseLabel(phase)}
        </span>
      {/each}
    </div>
  </PrimitiveStoryFrame>
{/snippet}

<Story asChild name="Every phase">{@render sheet(undefined)}</Story>

<Story asChild name="Every phase, dark">{@render sheet("dark")}</Story>

<Story asChild name="Every phase, light">{@render sheet("light")}</Story>
