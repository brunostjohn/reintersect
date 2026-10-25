<script lang="ts">
  import type { CallVoice } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { cn, FacehashAvatar } from "@reintersect/ui";
  import {
    faceIdentity,
    liveVoiceNumbers,
    oneFacePerPerson,
    voiceName,
  } from "$lib/components/calls/room/liveSpeakers";

  type StackSize = "label" | "center";

  interface Props {
    voices: readonly CallVoice[];
    current: string | null;
    speaking: boolean;
    size: StackSize;
  }

  const { voices, current, speaking, size }: Props = $props();

  const MAX_FACES = 4;

  const FACE: Record<StackSize, string> = {
    label: "size-4",
    center: "size-12 @md:size-16",
  };

  const OVERLAP: Record<StackSize, string> = {
    label: "-space-x-1",
    center: "-space-x-3",
  };

  const numbers = $derived(liveVoiceNumbers(voices));
  const faces = $derived(oneFacePerPerson(voices));
  const shown = $derived(faces.slice(0, MAX_FACES));
  const overflow = $derived(Math.max(0, faces.length - MAX_FACES));
  const currentFace = $derived(faceIdentity(voices, current));
</script>

<span class={cn("flex shrink-0 items-center", OVERLAP[size])} aria-hidden="true">
  {#each shown as voice (voice.voiceIdentity)}
    <span
      class={cn(
        "relative flex shrink-0 rounded-full ring-2 ring-background/80",
        FACE[size],
        "after:pointer-events-none after:absolute after:inset-0 after:rounded-full after:border after:border-brand-600 after:opacity-0 after:transition-opacity after:duration-150 motion-reduce:after:transition-none dark:after:border-brand-300",
        speaking && voice.voiceIdentity === currentFace && "after:opacity-100",
      )}
    >
      <FacehashAvatar
        id={voice.personId ?? voice.voiceIdentity}
        name={voiceName(voice, numbers)}
        imageUrl={null}
        sizes={size === "label" ? "16px" : "64px"}
        class={FACE[size]}
      />
    </span>
  {/each}

  {#if overflow > 0}
    <span
      class={cn(
        "relative flex shrink-0 items-center justify-center rounded-full bg-muted font-semibold tabular-nums text-muted-foreground ring-2 ring-background/80",
        size === "label" ? "h-4 min-w-4 px-1 text-[9px]" : "size-12 text-xs @md:size-16",
      )}
    >
      {m.calls_room_grouped_more({ count: overflow })}
    </span>
  {/if}
</span>
