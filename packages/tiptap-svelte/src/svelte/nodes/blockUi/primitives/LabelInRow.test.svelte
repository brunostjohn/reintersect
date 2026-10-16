<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import BlockUiLabel from "./BlockUiLabel.svelte";

  interface Props {
    label: ComponentProps<typeof BlockUiLabel>;
  }

  const { label }: Props = $props();

  let live = $state(false);

  setRichContentInteractive(() => live);
</script>

<!-- svelte-ignore a11y_consider_explicit_label -->
<button type="button" data-go-live onclick={() => (live = true)}></button>
<BlockUiLabel {...label} />
