<script lang="ts">
  import Archive from "@lucide/svelte/icons/archive";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { useConnectHydration } from "./connectHydration.svelte";
  import { viewerDay } from "./viewerTime";

  interface Props {
    endedAt: string | null;
    class?: string;
  }

  const { endedAt, class: className }: Props = $props();

  const hydration = useConnectHydration();

  const line = $derived(
    endedAt === null
      ? m.connect_viewer_disconnected_banner_undated()
      : m.connect_viewer_disconnected_banner({ date: viewerDay(endedAt, hydration.current) }),
  );
</script>

<div
  role="status"
  data-testid="connect-viewer-disconnected"
  class={cn(
    "flex items-start gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm text-muted-foreground",
    className,
  )}
>
  <Archive class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
  <p class="min-w-0">{line}</p>
</div>
