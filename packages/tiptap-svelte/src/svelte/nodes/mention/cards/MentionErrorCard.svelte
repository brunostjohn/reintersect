<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";

  interface Props {
    label?: string;
  }

  const { label = "Mention temporarily unavailable" }: Props = $props();
</script>

<div class="flex min-w-0 items-center gap-2.5 px-4 py-3.5" role="alert">
  <span
    class="bg-destructive/10 text-destructive flex size-8 shrink-0 items-center justify-center rounded-lg"
  >
    <CircleAlert class="size-3.5" aria-hidden="true" />
  </span>
  <div class="min-w-0">
    <p class="text-sm font-medium leading-tight">{label}</p>
    <p class="text-muted-foreground mt-1 text-xs leading-tight">Try again in a moment.</p>
  </div>
</div>
