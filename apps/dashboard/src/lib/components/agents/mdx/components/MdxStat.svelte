<script lang="ts">
  import { cn } from "@reintersect/ui";
  import { stringAttr } from "$lib/components/agents/mdx/attrs";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props: attributes }: Props = $props();

  const label = $derived(stringAttr(attributes.label) ?? "");
  const value = $derived(stringAttr(attributes.value) ?? "");
  const delta = $derived(stringAttr(attributes.delta));

  const deltaTone = $derived.by(() => {
    if (delta === undefined) return "";
    if (delta.startsWith("+")) return "text-emerald-600 dark:text-emerald-400";
    if (delta.startsWith("-")) return "text-red-600 dark:text-red-400";

    return "text-muted-foreground";
  });
</script>

{#if label.length > 0 && value.length > 0}
  <div
    class="bg-card border-card-foreground/15 @container flex min-h-20 flex-col rounded-lg border p-3"
  >
    <div class="flex items-start justify-between gap-2">
      <p class="notiptap text-muted-foreground m-0 text-xs font-medium">{label}</p>
      {#if delta}
        <p class={cn("notiptap m-0 text-xs font-medium tabular-nums", deltaTone)}>{delta}</p>
      {/if}
    </div>
    <p
      class="notiptap text-foreground mt-auto mb-0 pt-2 text-2xl font-semibold tracking-tight tabular-nums"
    >
      {value}
    </p>
  </div>
{/if}
