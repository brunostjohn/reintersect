<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { ChevronDown } from "@reintersect/ui/icons";
  import type { Component } from "svelte";

  interface Props {
    icon: Component<{ class?: string }>;
    text: string;
    toggle?: boolean;
  }

  const { icon: Icon, text, toggle = false }: Props = $props();
</script>

<Button variant="outline" class="rounded-full text-muted-foreground hover:text-foreground">
  <Icon class="size-4" />
  {text}
  {#if !toggle}
    <ChevronDown class="size-4" />
  {/if}
</Button>
