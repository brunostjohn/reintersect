<script lang="ts">
  import { numberAttr, stringAttr } from "@reintersect/agent-markdown-svelte";
  import { VideoMomentChip } from "@reintersect/tiptap-svelte";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props }: Props = $props();

  const assetId = $derived(stringAttr(props.assetId));
  const time = $derived(numberAttr(props.time));
  const label = $derived(stringAttr(props.label) ?? "");
</script>

{#if assetId !== undefined && time !== undefined && time >= 0}
  <VideoMomentChip {assetId} timeMs={Math.round(time * 1000)} {label} />
{/if}
