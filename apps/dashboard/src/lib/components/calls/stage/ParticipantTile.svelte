<script lang="ts">
  import type { CallParticipantView } from "$lib/components/calls/types";
  import Coffee from "@lucide/svelte/icons/coffee";
  import MicOff from "@lucide/svelte/icons/mic-off";
  import NotebookPen from "@lucide/svelte/icons/notebook-pen";
  import Pin from "@lucide/svelte/icons/pin";
  import PinOff from "@lucide/svelte/icons/pin-off";
  import WifiLow from "@lucide/svelte/icons/wifi-low";
  import WifiOff from "@lucide/svelte/icons/wifi-off";
  import { m } from "@reintersect/copy/messages";
  import { cn, Tooltip } from "@reintersect/ui";
  import { fade } from "svelte/transition";
  import { attachTrack } from "$lib/components/calls/room/trackAttach";
  import { useTileNote } from "$lib/components/calls/stage/live/tileNotes.svelte";
  import { useStageAway } from "./stageAway";
  import { formatAwayClock } from "./stepOutTime";
  import TileAvatar from "./TileAvatar.svelte";
  import TileRoomLabel from "./TileRoomLabel.svelte";
  import TileVoiceStack from "./TileVoiceStack.svelte";
  import { useTileVoices } from "./tileVoices.svelte";

  type TileSize = "grid" | "strip" | "spotlight";

  interface Props {
    participant: CallParticipantView;
    pinned: boolean;
    size?: TileSize;
    onPin: (identity: string | null) => void;
    class?: string;
    style?: string;
  }

  const { participant, pinned, size = "grid", onPin, class: className, style }: Props = $props();

  const AVATAR_SIZES: Record<TileSize, string> = {
    grid: "size-14 @xs:size-16 @md:size-24",
    strip: "size-9",
    spotlight: "size-20 @md:size-28",
  };

  const AVATAR_IMAGE_SIZES: Record<TileSize, string> = {
    grid: "96px",
    strip: "36px",
    spotlight: "112px",
  };

  const stageAway = useStageAway();
  const tileNote = useTileNote(() => participant.identity);
  const room = useTileVoices(() => participant);

  let nowMs = $state(Date.now());

  const awayUntilMs = $derived.by(() => {
    if (participant.isLocal && stageAway !== undefined) return stageAway.away?.untilMs ?? null;

    const untilMs = participant.awayUntilMs;

    return untilMs !== null && untilMs > nowMs ? untilMs : null;
  });

  $effect(() => {
    if (awayUntilMs === null) return;

    const timer = setTimeout(() => (nowMs = Date.now()), awayUntilMs - Date.now() + 250);

    return () => clearTimeout(timer);
  });

  const DIM = "transition-opacity duration-300 motion-reduce:transition-none";

  const pinLabel = $derived(pinned ? m.calls_stage_tile_unpin() : m.calls_stage_tile_pin());
  const connectionLabel = $derived(
    participant.quality === "lost"
      ? m.calls_stage_tile_connection_lost()
      : m.calls_stage_tile_connection_poor(),
  );
</script>

<div
  class={cn(
    "group relative overflow-hidden",
    size === "strip" ? "aspect-video w-full" : "aspect-video",
    className,
  )}
  {style}
  data-join-key={participant.isLocal ? "local" : participant.identity}
  data-join-tile
  data-speaking={participant.isSpeaking || undefined}
  data-away={awayUntilMs !== null || undefined}
>
  <div
    class="@container absolute inset-0 flex items-center justify-center overflow-hidden rounded-xl border border-border/70 bg-muted/50"
    data-join-content
  >
    {#if participant.cameraTrack}
      <video
        class={cn(
          "absolute inset-0 size-full object-cover",
          DIM,
          participant.isLocal && "-scale-x-100",
          awayUntilMs !== null && "opacity-45",
        )}
        autoplay
        playsinline
        muted
        {@attach attachTrack(participant.cameraTrack)}
      ></video>
    {:else if room.grouped && room.voices.length > 0 && size !== "strip"}
      <span class={cn(DIM, awayUntilMs !== null && "opacity-45")}>
        <TileVoiceStack
          voices={room.voices}
          current={room.current}
          speaking={participant.isSpeaking}
          size="center"
        />
      </span>
    {:else}
      <TileAvatar
        {participant}
        sizes={AVATAR_IMAGE_SIZES[size]}
        class={cn(AVATAR_SIZES[size], DIM, awayUntilMs !== null && "opacity-45")}
      />
    {/if}

    <div
      class={cn(
        "pointer-events-none absolute inset-0 rounded-xl border border-brand-600 transition-opacity duration-150 motion-reduce:transition-none dark:border-brand-300",
        participant.isSpeaking ? "opacity-100" : "opacity-0",
      )}
    ></div>

    {#if awayUntilMs !== null}
      {@const time = formatAwayClock(awayUntilMs)}
      <div
        class={cn(
          "absolute left-2 top-2 flex max-w-[calc(100%-3rem)] items-start gap-1.5 rounded-[10px] bg-background/70 px-2 py-0.5 text-[11px] font-medium leading-4 text-foreground backdrop-blur-md",
          size === "strip" && "left-1.5 top-1.5",
        )}
      >
        <span class="flex h-4 shrink-0 items-center">
          <Coffee class="size-3 text-muted-foreground" aria-hidden="true" />
        </span>

        {#if participant.isLocal && stageAway !== undefined}
          <span class="flex min-w-0 flex-col items-start @xs:flex-row @xs:items-center @xs:gap-1.5">
            <span class={cn("tabular-nums", size === "strip" && "sr-only")}>
              {m.calls_away_until({ time })}
            </span>
            <button
              type="button"
              class="rounded-full font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onclick={() => stageAway.comeBack()}
            >
              {m.calls_away_come_back()}
            </button>
          </span>
        {:else}
          <span class="min-w-0 tabular-nums">{m.calls_away_until({ time })}</span>
        {/if}
      </div>
    {/if}

    {#if tileNote.current && awayUntilMs === null}
      {#key tileNote.current.id}
        <div
          class={cn(
            "absolute left-2 top-2 flex max-w-[calc(100%-3rem)] items-center gap-1.5 rounded-full bg-background/70 px-2 py-0.5 text-[11px] font-medium text-foreground backdrop-blur-md",
            size === "strip" && "left-1.5 top-1.5",
          )}
          role="status"
          in:fade={{ duration: 150 }}
        >
          <NotebookPen class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span class={cn("truncate", size === "strip" && "sr-only")}
            >{tileNote.current.label}</span
          >
        </div>
      {/key}
    {/if}

    <div
      class={cn(
        "absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1 rounded-full bg-background/70 px-2 py-0.5 text-[11px] font-medium text-foreground backdrop-blur-md",
        size === "strip" && "bottom-1.5 left-1.5",
      )}
      data-join-chrome
    >
      {#if !participant.micEnabled}
        <MicOff class="size-3 shrink-0" aria-label={m.calls_stage_tile_muted()} />
      {/if}

      {#if room.grouped}
        <TileRoomLabel
          name={participant.name}
          sharing={participant.screenTrack !== null}
          voices={room.voices}
          current={room.current}
          speaking={participant.isSpeaking}
          stacked={participant.cameraTrack !== null || size === "strip"}
          compact={size === "strip"}
        />
      {:else}
        <span class="truncate">{participant.name}</span>
      {/if}

      {#if participant.isLocal}
        <span class="shrink-0 text-muted-foreground">{m.common_labels_you()}</span>
      {/if}

      {#if participant.quality === "poor" || participant.quality === "lost"}
        <span
          class="flex shrink-0 text-amber-600 dark:text-amber-400"
          role="img"
          aria-label={connectionLabel}
          title={connectionLabel}
        >
          {#if participant.quality === "lost"}
            <WifiOff class="size-3.5" />
          {:else}
            <WifiLow class="size-3.5" />
          {/if}
        </span>
      {/if}
    </div>

    <Tooltip.Root delayDuration={800}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <button
            {...props}
            type="button"
            aria-label={pinLabel}
            aria-pressed={pinned}
            class={cn(
              "absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-background/70 text-foreground backdrop-blur-md transition-opacity duration-150 hover:bg-background/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
              pinned
                ? "opacity-100"
                : "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100",
            )}
            onclick={() => onPin(pinned ? null : participant.identity)}
          >
            {#if pinned}
              <PinOff class="size-3.5" />
            {:else}
              <Pin class="size-3.5" />
            {/if}
          </button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>{pinLabel}</Tooltip.Content>
    </Tooltip.Root>
  </div>
</div>
