<script lang="ts">
  import type { CallVoice } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { COMPACT_MENU_CONTENT_CLASS, cn, FacehashAvatar, Popover } from "@reintersect/ui";
  import MorphName from "$lib/components/calls/recorder/MorphName.svelte";
  import {
    isNamedVoice,
    liveVoiceNumbers,
    oneFacePerPerson,
    voiceName,
  } from "$lib/components/calls/room/liveSpeakers";
  import TileVoiceStack from "./TileVoiceStack.svelte";

  interface Props {
    name: string;
    sharing: boolean;
    voices: readonly CallVoice[];
    current: string | null;
    speaking: boolean;
    stacked: boolean;
    compact?: boolean;
  }

  const { name, sharing, voices, current, speaking, stacked, compact = false }: Props = $props();

  const label = $derived(
    sharing ? m.calls_room_grouped_sharing({ name }) : m.calls_room_grouped_name({ name }),
  );
  const numbers = $derived(liveVoiceNumbers(voices));
  const faces = $derived(oneFacePerPerson(voices));
</script>

<Popover.Root>
  <Popover.Trigger>
    {#snippet child({ props })}
      <button
        {...props}
        type="button"
        class="pointer-events-auto flex min-w-0 items-center gap-1.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={m.calls_room_grouped_voices({ name })}
      >
        {#if stacked && voices.length > 0}
          <TileVoiceStack {voices} {current} {speaking} size="label" />
        {/if}
        <span class={cn("truncate", compact && "sr-only")}>{label}</span>
      </button>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content
    class={cn(COMPACT_MENU_CONTENT_CLASS, "w-64 p-1.5")}
    align="start"
    onOpenAutoFocus={(event) => event.preventDefault()}
  >
    <p class="px-1.5 pb-1 pt-0.5 text-[11px] font-medium text-muted-foreground">
      {m.calls_room_grouped_voices({ name })}
    </p>
    {#if voices.length === 0}
      <p class="px-1.5 pb-1 text-[13px] text-muted-foreground">{m.calls_room_no_one_spoken()}</p>
    {:else}
      <ul class="flex flex-col">
        {#each faces as voice (voice.voiceIdentity)}
          <li class="flex h-8 items-center gap-2 rounded-md px-1.5 text-[13px]">
            <FacehashAvatar
              id={voice.personId ?? voice.voiceIdentity}
              name={voiceName(voice, numbers)}
              imageUrl={null}
              sizes="20px"
              class="size-5 shrink-0"
            />
            <MorphName name={voiceName(voice, numbers)} class="font-medium" />
            {#if !isNamedVoice(voice)}
              <span class="min-w-0 truncate text-muted-foreground">
                {voice.suggestion
                  ? m.calls_room_might_be({ name: voice.suggestion.name })
                  : m.calls_room_grouped_unnamed()}
              </span>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </Popover.Content>
</Popover.Root>
