<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ChatRowFlash from "./ChatRowFlash.svelte";
  import { REPLY_TARGET_CLASS } from "./chatRowHighlight";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Row highlight",
    component: ChatRowFlash,
    parameters: { layout: "fullscreen" },
  });

  const ROWS = [
    { key: "rest", note: "At rest", attrs: {} },
    { key: "permalink", note: "Landed from a permalink", attrs: { "data-permalink-target": "" } },
    { key: "jump", note: "Landed from a jump", attrs: { "data-navigation-target": "" } },
  ] as const;
</script>

{#snippet rows()}
  <div class="flex flex-col gap-2 py-4">
    {#each ROWS as row (row.key)}
      <div {...row.attrs}>
        <div class="relative isolate px-4 py-2 text-sm">
          <ChatRowFlash />
          <p class="font-semibold">{row.note}</p>
          <p class="text-muted-foreground">ok 15, with a launch discount for the first 50 teams?</p>
        </div>
      </div>
    {/each}
    <div class={`px-4 py-2 text-sm ${REPLY_TARGET_CLASS}`}>
      <p class="font-semibold">Replying to this message</p>
      <p class="text-muted-foreground">@Theo did you change the sender name in Loops last week?</p>
    </div>
    <div data-navigation-target="">
      <article class="relative isolate mx-4 rounded-lg border border-border/70 bg-card px-3 py-2.5">
        <ChatRowFlash class="rounded-[inherit]" />
        <p class="text-[13px] font-medium">A rounded card keeps its radius</p>
      </article>
    </div>
  </div>
{/snippet}

<Story name="Every state, dark" asChild>
  <PrimitiveStoryFrame theme="dark">{@render rows()}</PrimitiveStoryFrame>
</Story>

<Story name="Every state, light" asChild>
  <PrimitiveStoryFrame theme="light">{@render rows()}</PrimitiveStoryFrame>
</Story>
