<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    label?: string;
  }

  const { label = m.mentions_error_card_title() }: Props = $props();
</script>

<div class="flex min-w-0 items-center gap-2.5 px-4 py-3.5" role="alert">
  <span
    class="bg-destructive/10 text-destructive flex size-8 shrink-0 items-center justify-center rounded-lg"
  >
    <CircleAlert class="size-3.5" aria-hidden="true" />
  </span>
  <div class="min-w-0">
    <p class="text-sm font-medium leading-tight">{label}</p>
    <p class="text-muted-foreground mt-1 text-xs leading-tight">
      {m.mentions_error_card_description()}
    </p>
  </div>
</div>
