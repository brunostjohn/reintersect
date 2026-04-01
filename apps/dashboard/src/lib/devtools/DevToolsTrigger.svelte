<script lang="ts">
  import LogoOnly from "$lib/components/LogoOnly.svelte";
  import { devToolsStore } from "$lib/devtools/devToolsStore.svelte";
</script>

<button
  type="button"
  onclick={() => (devToolsStore.open = true)}
  class="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full bg-brand-600 p-4 font-semibold text-white shadow-lg transition-colors hover:bg-brand-700"
>
  <LogoOnly class="size-6" />
  Dev Tools
</button>
