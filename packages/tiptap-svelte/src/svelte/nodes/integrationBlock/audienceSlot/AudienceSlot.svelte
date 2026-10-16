<script lang="ts">
  import { Render } from "@humanspeak/svelte-render";
  import { AudienceSlotAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
  import { decodeAttrs } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { Option } from "effect";
  import { untrack } from "svelte";
  import { renderBlockUi } from "#svelte/staticRenderer/blockUi.ts";
  import { audienceSlotRenderers } from "./slotRoot.ts";
  import { enterAudienceSlot, useAudienceSlots } from "./slots.ts";

  interface Props {
    attrs: unknown;
  }

  const { attrs }: Props = $props();

  const slots = useAudienceSlots();
  const slot = untrack(
    () => Option.getOrUndefined(decodeAttrs(AudienceSlotAttrsSchema, attrs))?.slot,
  );

  const tree = $derived(slot === undefined ? undefined : slots?.treeOf(slot));
  const rendered = $derived(
    tree === undefined || slot === undefined
      ? undefined
      : Option.getOrUndefined(renderBlockUi(tree, { renderers: audienceSlotRenderers(slot) })),
  );

  if (slots && slot !== undefined) enterAudienceSlot(slots, slot);
</script>

{#if rendered}
  <Render of={rendered} />
{/if}
