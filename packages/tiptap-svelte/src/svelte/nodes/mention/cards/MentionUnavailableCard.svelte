<script lang="ts">
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    label: string;
  }

  const { label }: Props = $props();
</script>

<div class="flex min-w-0 items-center gap-2.5 px-4 py-3.5">
  <span
    class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
  >
    <EyeOff class="size-3.5" aria-hidden="true" />
  </span>
  <div class="min-w-0">
    <p class="truncate text-sm font-medium leading-tight">{label}</p>
    <p class="mt-1 text-xs leading-tight text-muted-foreground">
      {m.mentions_unavailable_description()}
    </p>
  </div>
</div>
