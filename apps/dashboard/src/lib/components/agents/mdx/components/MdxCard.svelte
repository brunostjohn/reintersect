<script lang="ts">
  import type { Snippet } from "svelte";
  import { Card, cn } from "@reintersect/ui";
  import { stringAttr } from "$lib/components/agents/mdx/attrs";

  interface Props {
    props: Record<string, unknown>;
    children: Snippet;
  }

  const { props: attributes, children }: Props = $props();

  const title = $derived(stringAttr(attributes.title));
  const description = $derived(stringAttr(attributes.description));
  const hasHeader = $derived(title !== undefined || description !== undefined);
</script>

<Card.Root class="my-3">
  {#if hasHeader}
    <Card.Header class="space-y-1 p-4 pb-0">
      {#if title}
        <Card.Title class="text-base leading-snug">{title}</Card.Title>
      {/if}
      {#if description}
        <Card.Description>{description}</Card.Description>
      {/if}
    </Card.Header>
  {/if}
  <Card.Content
    class={cn("p-4 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0", hasHeader && "pt-2.5")}
  >
    {@render children()}
  </Card.Content>
</Card.Root>
