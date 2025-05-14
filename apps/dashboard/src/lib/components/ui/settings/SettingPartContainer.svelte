<script lang="ts">
  import { Separator } from "@reintersect/ui";
  import type { Snippet } from "svelte";

  interface Props {
    title: string;
    description: string;
    children?: Snippet;
  }

  const { title, description, children }: Props = $props();
</script>

<div class="h-full space-y-6 p-4">
  <div>
    <h3 class="text-lg font-medium">{title}</h3>
    <p class="text-muted-foreground text-sm">{description}</p>
  </div>
  <Separator />
  {@render children?.()}
</div>
