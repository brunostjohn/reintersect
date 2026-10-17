<script lang="ts">
  import type Coffee from "@lucide/svelte/icons/coffee";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    icon: typeof Coffee;
    label: string;
    hint?: string;
    destructive?: boolean;
    disabled?: boolean;
    onclick: () => void;
  }

  const {
    icon: Icon,
    label,
    hint,
    destructive = false,
    disabled = false,
    onclick,
  }: Props = $props();
</script>

<button
  type="button"
  {disabled}
  class={cn(
    "flex min-h-11 w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left text-base leading-6 text-primary outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
    destructive &&
      "text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10 dark:text-red-400",
  )}
  {onclick}
>
  <span class="flex h-6 shrink-0 items-center">
    <Icon class="size-5" aria-hidden="true" />
  </span>
  <span class="flex min-w-0 flex-col">
    <span>{label}</span>
    {#if hint}
      <span class="text-sm text-muted-foreground">{hint}</span>
    {/if}
  </span>
</button>
