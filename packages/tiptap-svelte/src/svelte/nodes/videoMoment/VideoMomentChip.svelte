<script lang="ts">
  import Play from "@lucide/svelte/icons/play";
  import { m } from "@reintersect/copy/messages";
  import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
  import { cn } from "@reintersect/ui/utils";
  import { toast } from "svelte-sonner";
  import { mentionChipClass } from "#svelte/nodes/mention/chipClass.ts";
  import { useVideoAdapter } from "#svelte/nodes/video/adapter.ts";
  import { useVideoPlayerRegistry } from "#svelte/nodes/video/playerRegistry.svelte.ts";

  interface Props {
    assetId: string;
    timeMs: number;
    label: string;
    selected?: boolean;
    onPlayerMissing?: () => void;
    class?: string;
  }

  const {
    assetId,
    timeMs,
    label,
    selected = false,
    onPlayerMissing,
    class: className,
  }: Props = $props();

  const registry = useVideoPlayerRegistry();
  const adapter = useVideoAdapter();

  const timestamp = $derived(formatVideoTimestamp(timeMs));
  const accessibleLabel = $derived(
    label
      ? m.video_moment_chip_play_label({ label, time: timestamp })
      : m.video_moment_chip_play_video({ time: timestamp }),
  );

  const openMoment = async () => {
    if (!adapter) return;

    const result = await adapter
      .openMoment({ assetId, timeMs, label })
      .catch(() => "unavailable" as const);

    if (result === "unavailable") toast.error(m.video_moment_unavailable());
  };

  const activate = (event: MouseEvent) => {
    event.stopPropagation();

    if (registry?.has(assetId)) {
      registry.seekTo(assetId, timeMs, { play: true, source: "moment_chip" });
      return;
    }

    if (onPlayerMissing) return onPlayerMissing();

    return openMoment();
  };
</script>

<button
  type="button"
  data-type="videoMoment"
  data-asset-id={assetId}
  data-time-ms={timeMs}
  data-label={label}
  class={cn(
    mentionChipClass(false),
    "cursor-pointer",
    selected && "mention-chip-node-selected",
    className,
  )}
  aria-label={accessibleLabel}
  onclick={activate}
>
  <Play class="size-3 shrink-0 fill-current" aria-hidden="true" />
  <span class="tabular-nums">{timestamp}</span>
  {#if label}
    <span class="max-w-[16ch] truncate text-muted-foreground">{label}</span>
  {/if}
</button>
