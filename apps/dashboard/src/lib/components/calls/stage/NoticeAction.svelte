<script lang="ts">
  import type { Snippet } from "svelte";
  import { Button, cn } from "@reintersect/ui";

  interface Props {
    brand?: boolean;
    pending?: boolean;
    onclick: () => void;
    children: Snippet;
  }

  const { brand = false, pending = false, onclick, children }: Props = $props();
</script>

<Button
  class={cn(
    "h-8 rounded-full border px-3.5 text-[13px]",
    brand
      ? "border-transparent bg-brand-600 text-white hover:bg-brand-700"
      : "border-card-foreground/15 bg-primary-foreground/90 text-primary hover:bg-muted/60",
  )}
  disabled={pending}
  aria-busy={pending || undefined}
  {onclick}
>
  {@render children()}
</Button>
