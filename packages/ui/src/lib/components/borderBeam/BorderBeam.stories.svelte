<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { BorderBeam } from "./index";

  const { Story } = defineMeta({
    title: "BorderBeam",
    component: BorderBeam,
    tags: ["autodocs"],
  });
</script>

{#snippet card(label: string)}
  <div
    class="flex h-[72px] w-[360px] items-center rounded-xl border border-border bg-card px-4 text-sm"
  >
    {label}
  </div>
{/snippet}

<Story name="Default" asChild>
  <BorderBeam> {@render card("Working on it…")} </BorderBeam>
</Story>

<Story name="Ocean" asChild>
  <BorderBeam colorVariant="ocean" theme="auto">
    {@render card("Ocean, following the viewer's theme")}
  </BorderBeam>
</Story>

<Story name="Thin row" asChild>
  <BorderBeam colorVariant="ocean" strength={0.8}>
    <div
      class="flex h-8 w-[420px] items-center gap-2 rounded-lg bg-muted/40 px-2 text-[13px] text-muted-foreground"
    >
      Thinking about the retry ladder…
    </div>
  </BorderBeam>
</Story>

<Story name="Settled" asChild>
  <BorderBeam active={false}> {@render card("Done in 1m 12s.")} </BorderBeam>
</Story>
