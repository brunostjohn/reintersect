<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MachineText from "./MachineText.svelte";
  import PrimitiveStoryFrame, { type StoryTheme } from "./PrimitiveStoryFrame.svelte";
  import { PHASE_TITLES, SMART_LINES } from "./primitiveStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Primitives/Machine text",
    component: MachineText,
    parameters: { layout: "fullscreen" },
  });

  const TYPE_SIZES = ["text-[11px]", "text-xs", "text-[13px]", "text-sm"];
</script>

{#snippet sheet(width: "column" | "narrow", theme: StoryTheme | undefined)}
  <PrimitiveStoryFrame {theme} {width} class="px-4">
    <div class="flex flex-col gap-2">
      <p class="text-xs font-medium text-muted-foreground">One line, truncating</p>
      {#each TYPE_SIZES as size (size)}
        <MachineText class={size}>{SMART_LINES.long}</MachineText>
      {/each}
    </div>

    <div class="flex flex-col gap-2">
      <p class="text-xs font-medium text-muted-foreground">Wrapping in full</p>
      <MachineText wrap class="text-[13px] leading-5">{SMART_LINES.long}</MachineText>
    </div>

    <div class="flex flex-col gap-2">
      <p class="text-xs font-medium text-muted-foreground">
        A machine title beside a person's title
      </p>
      <MachineText class="text-[13px] font-medium text-foreground/70">
        {PHASE_TITLES.waiting}
      </MachineText>
      <span class="text-[13px] font-medium text-foreground/85">SAML for the Hexclave pilot</span>
    </div>
  </PrimitiveStoryFrame>
{/snippet}

<Story asChild name="Sizes and wrapping">{@render sheet("column", undefined)}</Story>

<Story asChild name="Sizes and wrapping, dark">{@render sheet("column", "dark")}</Story>

<Story asChild name="Sizes and wrapping, light">{@render sheet("column", "light")}</Story>

<Story asChild name="Narrow container, dark">{@render sheet("narrow", "dark")}</Story>
