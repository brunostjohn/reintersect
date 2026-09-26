<script lang="ts">
  import type { TextReactionTarget } from "./types.ts";
  import type { useTextReactionAnchors } from "./useTextReactionAnchors.svelte.ts";
  import { m } from "@reintersect/copy/messages";
  import { Drawer } from "@reintersect/ui";
  import TextReactionRows from "./TextReactionRows.svelte";

  interface Props {
    anchors: ReturnType<typeof useTextReactionAnchors>;
    target: TextReactionTarget;
  }

  const { anchors, target }: Props = $props();

  const open = $derived(anchors.surface === "drawer" && anchors.open !== null);
  const group = $derived(anchors.lastOpen);

  const setOpen = (next: boolean) => {
    if (!next) anchors.closeReactions();
  };
</script>

<Drawer.Root bind:open={() => open, setOpen}>
  <Drawer.Content class="max-h-[80dvh]">
    <Drawer.Header class="pb-2 text-left">
      <Drawer.Title class="text-base">{m.text_reactions_drawer_title()}</Drawer.Title>
      {#if group}
        <Drawer.Description class="line-clamp-2 text-sm text-muted-foreground">
          “{group.anchor.exact}”
        </Drawer.Description>
      {/if}
    </Drawer.Header>
    <div class="overflow-y-auto px-4 pb-6">
      {#if group}
        {#key group.key}
          <TextReactionRows {group} {target} live={false} />
        {/key}
      {/if}
    </div>
  </Drawer.Content>
</Drawer.Root>
