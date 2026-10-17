<script lang="ts">
  import type { IconName } from "@reintersect/tiptap/isomorphic/blockUi";
  import AppMark from "#svelte/nodes/blockUi/frame/appMark/AppMark.svelte";
  import { useBlockUiFrame } from "#svelte/nodes/blockUi/frame/host.ts";
  import { LUCIDE_ICONS } from "#svelte/nodes/blockUi/text/icon/lucideIcons.ts";

  interface Props {
    name: IconName;
    class?: string;
  }

  const { name, class: className }: Props = $props();

  const frame = useBlockUiFrame();
</script>

{#if name === "app"}
  <AppMark
    src={frame.attribution?.iconUrl}
    srcset={frame.attribution?.iconSrcset}
    size="inline"
    class={className}
  />
{:else}
  {@const Glyph = LUCIDE_ICONS[name]}
  <Glyph class={className} aria-hidden="true" />
{/if}
