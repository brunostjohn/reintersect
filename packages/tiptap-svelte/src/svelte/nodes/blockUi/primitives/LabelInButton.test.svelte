<script lang="ts">
  import BlockUiLabel from "./BlockUiLabel.svelte";

  interface Props {
    text: string;
  }

  const { text }: Props = $props();
</script>

<button type="button" data-control><BlockUiLabel labelRole="action" {text} /></button>
