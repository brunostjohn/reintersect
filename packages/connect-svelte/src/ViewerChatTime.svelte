<script lang="ts">
  import { cn } from "@reintersect/ui/utils";
  import { useConnectHydration } from "./connectHydration.svelte";
  import { chatTimeLabel, chatTimeTitle } from "./viewerChatTime";

  interface Props {
    time: string;
    href?: string | null;
    class?: string;
  }

  const { time, href = null, class: className }: Props = $props();

  const hydration = useConnectHydration();

  const label = $derived(chatTimeLabel(time, hydration.current));
  const title = $derived(chatTimeTitle(time, hydration.current));
</script>

{#if href === null}
  <p
    class={cn(
      "shrink-0 whitespace-nowrap text-xs leading-5 text-muted-foreground tabular-nums",
      className,
    )}
    {title}
  >
    <time datetime={time}>{label}</time>
  </p>
{:else}
  <a
    {href}
    class={cn(
      "shrink-0 whitespace-nowrap rounded-sm text-xs leading-5 text-muted-foreground tabular-nums transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      className,
    )}
    {title}
  >
    <time datetime={time}>{label}</time>
  </a>
{/if}
