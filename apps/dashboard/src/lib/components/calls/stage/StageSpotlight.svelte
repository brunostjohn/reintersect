<script lang="ts">
  import type { CallScreenShare } from "$lib/components/calls/room/types";
  import type { CallParticipantView } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { computeStageLayout } from "$lib/components/calls/room/stageLayout";
  import ParticipantTile from "./ParticipantTile.svelte";
  import ScreenShareTile from "./ScreenShareTile.svelte";

  interface Props {
    participants: readonly CallParticipantView[];
    screenShare: CallScreenShare;
    pinnedIdentity: string | null;
    localIdentity: string | null;
    onPin: (identity: string | null) => void;
    class?: string;
  }

  const {
    participants,
    screenShare,
    pinnedIdentity,
    localIdentity,
    onPin,
    class: className,
  }: Props = $props();

  const layout = $derived(
    computeStageLayout({
      participants,
      screenShare,
      pinnedIdentity,
      localIdentity,
      page: 0,
      viewport: { width: 0, height: 0 },
    }),
  );
  const presenter = $derived(
    participants.find(({ identity }) => identity === screenShare.identity),
  );
</script>

<div class={cn("@container size-full min-h-0", className)}>
  <div class="flex size-full min-h-0 flex-col gap-2 @2xl:flex-row">
    <div class="flex min-h-0 min-w-0 flex-1 items-center justify-center [container-type:size]">
      <ScreenShareTile
        track={screenShare.track}
        presenterName={presenter?.name ?? m.calls_stage_presenter_fallback_name()}
        isLocal={presenter?.isLocal ?? false}
      />
    </div>

    <div
      class="flex shrink-0 gap-2 overflow-x-auto [justify-content:safe_center] @2xl:w-52 @2xl:flex-col @2xl:overflow-y-auto @2xl:overflow-x-hidden"
    >
      {#each layout.filmstrip as participant (participant.identity)}
        <ParticipantTile
          {participant}
          pinned={participant.identity === pinnedIdentity}
          size="strip"
          {onPin}
          class="w-48 shrink-0 @2xl:w-full"
        />
      {/each}

      {#if layout.overflowCount > 0}
        <div
          class="flex aspect-video w-48 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-muted/50 text-xs text-muted-foreground tabular-nums @2xl:w-full"
        >
          {m.calls_stage_filmstrip_overflow({ count: layout.overflowCount })}
        </div>
      {/if}
    </div>
  </div>
</div>
