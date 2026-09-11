<script lang="ts">
  interface Props {
    compact?: boolean;
  }

  const { compact = false }: Props = $props();
</script>

<div data-stub-compact={compact}></div>
