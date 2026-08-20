<script lang="ts">
  import type { Snippet } from "svelte";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import Info from "@lucide/svelte/icons/info";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { cn } from "@reintersect/ui";
  import { enumAttr, stringAttr } from "$lib/components/agents/mdx/attrs";

  interface Props {
    props: Record<string, unknown>;
    children: Snippet;
  }

  const { props: attributes, children }: Props = $props();

  const CALLOUT_VARIANTS = ["info", "success", "warning", "danger"] as const;

  const VARIANT_CLASSES = {
    info: "border-card-foreground/15",
    success: "border-emerald-500/40",
    warning: "border-amber-500/40",
    danger: "border-destructive/50",
  };

  const VARIANT_ICON_CLASSES = {
    info: "text-muted-foreground",
    success: "text-emerald-500",
    warning: "text-amber-500",
    danger: "text-destructive",
  };

  const VARIANT_ICONS = {
    info: Info,
    success: CircleCheck,
    warning: TriangleAlert,
    danger: CircleAlert,
  };

  const variant = $derived(enumAttr(CALLOUT_VARIANTS, attributes.variant, "info"));
  const title = $derived(stringAttr(attributes.title));
  const Icon = $derived(VARIANT_ICONS[variant]);
</script>

<div
  class={cn("my-3 flex gap-2.5 rounded-lg border p-3.5 text-sm", VARIANT_CLASSES[variant])}
  role={variant === "danger" ? "alert" : "note"}
>
  <Icon class={cn("mt-0.5 size-4 shrink-0", VARIANT_ICON_CLASSES[variant])} />
  <div class="min-w-0 flex-1 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
    {#if title}
      <p class="notiptap text-foreground mt-0 mb-1 font-medium">{title}</p>
    {/if}
    {@render children()}
  </div>
</div>
