<script lang="ts">
  import { optionOrAlt } from "$lib/hooks/isMac.svelte";
</script>

<p class="flex items-center gap-1 text-xs text-white/60">
  Hold
  <kbd
    class="inline-flex items-center rounded border border-white/15 bg-white/10 px-1 py-px align-middle font-sans text-[0.9em] leading-none"
  >
    {optionOrAlt}
  </kbd>
  to skip the dialog
</p>
