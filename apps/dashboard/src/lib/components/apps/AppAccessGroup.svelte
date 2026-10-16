<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AppAccessQualifier, AppAccessVariant } from "./types";
  import { cn } from "@reintersect/ui";

  interface Props {
    icon: AppAccessQualifier["icon"];
    title: string;
    hint: string;
    variant: AppAccessVariant;
    children: Snippet;
  }

  const { icon: Icon, title, hint, variant, children }: Props = $props();

  const headingId = $props.id();
</script>

<section
  aria-labelledby={headingId}
  class={cn(
    "grid grid-cols-[1rem_minmax(0,1fr)] gap-x-3",
    variant === "panel" ? "rounded-xl border bg-background p-4" : "px-4 py-3.5",
  )}
>
  <span class="flex h-5 items-center text-muted-foreground">
    <Icon class="size-4" aria-hidden="true" />
  </span>
  <h3 id={headingId} class="text-sm font-medium leading-5">{title}</h3>
  <p class="col-start-2 text-pretty text-xs text-muted-foreground">{hint}</p>
  <div class="col-start-2 mt-3">
    {@render children()}
  </div>
</section>
