<script lang="ts">
  import type { AnchoredReactionSurface } from "./anchoredReactionSurface.svelte.ts";
  import { COMPACT_MENU_CONTENT_CLASS, cn, Popover, Tooltip } from "@reintersect/ui";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import TextReactionRows from "./TextReactionRows.svelte";

  interface Props {
    anchors: AnchoredReactionSurface;
  }

  const { anchors }: Props = $props();

  const circleWritable = useCircleWritable();
  const readOnly = $derived(anchors.readOnly || !circleWritable.current);

  const CARD_CLASS = cn(
    COMPACT_MENU_CONTENT_CLASS,
    "w-max min-w-[min(15rem,calc(100vw-1rem))] max-w-[min(22rem,calc(100vw-1rem))] px-1 py-1 [&_[role=img]>span]:ring-primary-foreground",
  );

  const open = $derived(anchors.surface === "popover" && anchors.open !== null);
  const group = $derived(anchors.lastOpen);
  const anchor = $derived(
    anchors.container === null
      ? null
      : {
          contextElement: anchors.container,
          getBoundingClientRect: () => anchors.openRect ?? new DOMRect(),
        },
  );

  const setOpen = (next: boolean) => {
    if (!next) anchors.closeReactions();
  };

  const onInteractOutside = (event: PointerEvent) => {
    if (!anchors.ownsTarget(event.target)) anchors.closeReactions();
  };
</script>

<Popover.Root {open} onOpenChange={setOpen}>
  <Popover.Content
    customAnchor={anchor}
    side="top"
    sideOffset={6}
    collisionPadding={8}
    onOpenAutoFocus={(event) => event.preventDefault()}
    {onInteractOutside}
    class={CARD_CLASS}
  >
    {#if group}
      {#key group.key}
        <Tooltip.Provider delayDuration={700}>
          <TextReactionRows
            {group}
            id={anchors.id}
            viewerKey={anchors.viewerKey}
            presentation={anchors.presentation}
            live={false}
            onReact={readOnly ? undefined : (emoji) => anchors.react(group, emoji)}
            onUnreact={readOnly ? undefined : (emoji) => anchors.unreact(group, emoji)}
          />
        </Tooltip.Provider>
      {/key}
    {/if}
  </Popover.Content>
</Popover.Root>
