<script lang="ts">
  import { useSettingsRoutePrefetch } from "$lib/prefetches/settings/useSettingsRoutePrefetch.svelte";

  interface Props {
    href?: string;
  }

  const { href = "/settings" }: Props = $props();

  useSettingsRoutePrefetch(() => ({ href }));
</script>
