<script lang="ts">
  import type { Snippet } from "svelte";
  import { Button, cn } from "@reintersect/ui";
  import { PILL_SURFACE } from "$lib/components/calls/stage/controlStyles";

  interface Props {
    tone: "join" | "neutral";
    type?: "button" | "submit";
    href?: string;
    disabled?: boolean;
    onclick?: () => void;
    class?: string;
    children: Snippet;
  }

  const {
    tone,
    type = "button",
    href,
    disabled = false,
    onclick,
    class: className,
    children,
  }: Props = $props();

  const TONES = {
    join: "bg-brand-600 text-white shadow-md hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80 disabled:opacity-100",
    neutral: cn(PILL_SURFACE, "hover:bg-muted hover:text-primary dark:hover:bg-card-foreground/20"),
  };
</script>

<Button
  {type}
  {href}
  {disabled}
  {onclick}
  class={cn("h-12 gap-2 rounded-full px-6 [&>svg]:!size-5", TONES[tone], className)}
>
  {@render children()}
</Button>
