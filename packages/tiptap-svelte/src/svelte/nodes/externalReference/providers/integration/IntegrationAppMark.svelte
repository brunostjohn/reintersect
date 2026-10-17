<script lang="ts">
  import type { AppMarkSize } from "#svelte/nodes/blockUi/frame/appMark/AppMark.svelte";
  import type { BlockUiAttribution } from "#svelte/nodes/blockUi/frame/types.ts";
  import AppMark from "#svelte/nodes/blockUi/frame/appMark/AppMark.svelte";

  interface Props {
    app: BlockUiAttribution | undefined;
    size?: AppMarkSize;
    class?: string;
  }

  const { app, size = "chip", class: className }: Props = $props();
</script>

<AppMark src={app?.iconUrl} srcset={app?.iconSrcset} {size} class={className} />
