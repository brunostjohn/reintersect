<script lang="ts">
  import type { Snippet } from "svelte";
  import { Command } from "@reintersect/ui";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<AvatarDataStoryProvider>
  <Command.Root
    shouldFilter={false}
    class="w-[min(100%,42rem)] rounded-xl border border-card-foreground/15 bg-primary-foreground text-primary"
  >
    <Command.List class="max-h-none p-2"> {@render children()} </Command.List>
  </Command.Root>
</AvatarDataStoryProvider>
