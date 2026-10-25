<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";

  interface Props {
    text: string;
  }

  const { text }: Props = $props();
</script>

<p class="compare-flow-relief mt-1.5 flex items-center gap-1.5">
  <Icon id="check" size={13} />
  {text}
</p>
