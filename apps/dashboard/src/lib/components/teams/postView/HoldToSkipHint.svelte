<script lang="ts">
  import { optionOrAlt } from "$lib/hooks/isMac.svelte";
</script>

<p class="flex items-center gap-1 text-xs text-muted-foreground">
  Hold
  <kbd
    class="inline-flex items-center rounded border border-border bg-muted px-1 py-px align-middle font-sans text-[0.9em] leading-none text-muted-foreground"
  >
    {optionOrAlt}
  </kbd>
  to skip the dialog
</p>
