<script lang="ts">
  import type { CallProfile, CallVoice } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { cn, FacehashAvatar, Tooltip } from "@reintersect/ui";
  import { Array } from "effect";
  import { scale } from "svelte/transition";
  import {
    attributedVoiceName,
    faceIdentity,
    isNamedVoice,
    liveVoiceNumbers,
    oneFacePerPerson,
    voiceLabel,
    voiceName,
  } from "$lib/components/calls/room/liveSpeakers";

  interface Props {
    voices: readonly CallVoice[];
    profiles: ReadonlyMap<string, CallProfile>;
    speakingIdentity: string | null;
    class?: string;
  }

  const { voices, profiles, speakingIdentity, class: className }: Props = $props();

  const ENTER = { start: 0.9, duration: 150 };

  const [unnamed, named] = $derived(Array.partition(oneFacePerPerson(voices), isNamedVoice));
  const numbers = $derived(liveVoiceNumbers(voices));
  const speakingFace = $derived(faceIdentity(voices, speakingIdentity));
</script>

{#if voices.length > 0}
  <!-- biome-ignore lint/a11y/useSemanticElements: a read-only group of voice chips, not form controls a fieldset would hold -->
  <div
    role="group"
    aria-label={m.calls_room_voices_label()}
    class={cn("flex min-w-0 items-center justify-end gap-1.5", className)}
  >
    {#each unnamed as voice (voice.voiceIdentity)}
      <span
        class={cn(
          "flex h-6 min-w-6 shrink items-center justify-center gap-1 rounded-full border px-1.5 text-xs font-medium tabular-nums transition-colors @md/strip:min-w-0 @md/strip:px-2",
          voice.voiceIdentity === speakingFace
            ? "border-brand-600 text-foreground dark:border-brand-300"
            : "border-border/70 text-muted-foreground",
        )}
        in:scale={ENTER}
      >
        <span class="hidden shrink-0 @md/strip:inline">{voiceLabel(voice, numbers)}</span>
        <span class="@md/strip:hidden" aria-hidden="true">
          {numbers.get(voice.voiceIdentity) ?? voice.index + 1}
        </span>
        <span class="sr-only @md/strip:hidden">{voiceLabel(voice, numbers)}</span>
        {#if voice.suggestion}
          <span
            class="hidden min-w-0 truncate font-normal text-muted-foreground/80 @md/strip:inline"
          >
            {m.calls_room_might_be({ name: voice.suggestion.name })}
          </span>
        {/if}
      </span>
    {/each}

    {#if named.length > 0}
      <span class="flex shrink-0 items-center -space-x-1.5">
        {#each named as voice (voice.voiceIdentity)}
          {@const profile = voice.memberId === null ? undefined : profiles.get(voice.memberId)}
          {@const name = voiceName(voice, numbers)}
          {@const label = attributedVoiceName(voice, numbers)}
          <Tooltip.Root delayDuration={700}>
            <Tooltip.Trigger>
              {#snippet child({ props })}
                <span
                  {...props}
                  class={cn(
                    "relative flex size-6 rounded-full ring-2 ring-background",
                    voice.voiceIdentity === speakingFace &&
                      "after:absolute after:inset-0 after:rounded-full after:border after:border-brand-600 dark:after:border-brand-300",
                  )}
                  aria-label={label}
                  role="img"
                  in:scale={ENTER}
                >
                  <FacehashAvatar
                    id={voice.personId ?? voice.voiceIdentity}
                    {name}
                    imageUrl={profile?.image ?? null}
                    sizes="24px"
                    class="size-6"
                  />
                </span>
              {/snippet}
            </Tooltip.Trigger>
            <Tooltip.Content>{label}</Tooltip.Content>
          </Tooltip.Root>
        {/each}
      </span>
    {/if}
  </div>
{/if}
