<script lang="ts">
  import Globe from "@lucide/svelte/icons/globe";
</script>

<div
  class="flex flex-col gap-2 rounded-md border border-yellow-500/30 bg-gradient-to-tr from-background to-yellow-500/20 p-4 text-sm"
>
  <div class="flex items-center gap-2">
    <Globe class="size-5 shrink-0 text-yellow-600 dark:text-yellow-500" />
    <p class="font-medium leading-none">You're Offline</p>
  </div>
  <p class="text-sm leading-relaxed text-muted-foreground">
    While you can still view Reintersect, you won't be able to make changes until you're back
    online.
  </p>
</div>
