<script lang="ts">
  import type { CallParticipantView, CallViewerKind } from "$lib/components/calls/types";
  import Mic from "@lucide/svelte/icons/mic";
  import MicOff from "@lucide/svelte/icons/mic-off";
  import Pin from "@lucide/svelte/icons/pin";
  import UserPlus from "@lucide/svelte/icons/user-plus";
  import Video from "@lucide/svelte/icons/video";
  import VideoOff from "@lucide/svelte/icons/video-off";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Tooltip } from "@reintersect/ui";
  import { analytics } from "$lib/analytics";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import InviteToCallDialog from "$lib/components/calls/invite/InviteToCallDialog.svelte";
  import { usePostCallsState } from "$lib/components/calls/postCallsState.svelte";
  import { useCallRelationships } from "$lib/components/calls/relationships/callRelationships.svelte";
  import GuestPersonCard from "$lib/components/calls/relationships/GuestPersonCard.svelte";
  import {
    isNamedVoice,
    liveVoiceNumbers,
    oneFacePerPerson,
    voiceName,
  } from "$lib/components/calls/room/liveSpeakers";
  import TileAvatar from "$lib/components/calls/stage/TileAvatar.svelte";
  import { GROUPED_MIN, useDeviceVoices } from "$lib/components/calls/stage/tileVoices.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import PeoplePersonCard from "./PeoplePersonCard.svelte";

  interface Props {
    participants: readonly CallParticipantView[];
    pinnedIdentity: string | null;
    presenterIdentity: string | null;
    onPin: (identity: string | null) => void;
    viewer: CallViewerKind;
  }

  const { participants, pinnedIdentity, presenterIdentity, onPin, viewer }: Props = $props();

  const postCalls = usePostCallsState();
  const relationships = useCallRelationships();
  const circleWritable = useCircleWritable();
  const voicesOf = useDeviceVoices();
  const callNoun = useCallNoun();

  let inviteOpen = $state(false);
  let inviteSession = $state(0);

  const inviteCall = $derived(
    viewer === "member" && circleWritable.current ? postCalls?.liveCall : undefined,
  );

  const openInvite = () => {
    inviteSession += 1;
    inviteOpen = true;
  };

  const GLYPH = "flex size-7 items-center justify-center [&_svg]:size-3.5";

  const labelsFor = (participant: CallParticipantView) =>
    [
      participant.isLocal ? m.common_labels_you() : null,
      participant.kind === "guest" ? m.calls_panel_people_guest() : null,
      participant.identity === presenterIdentity ? m.calls_panel_people_presenting() : null,
    ].filter((label) => label !== null);

  const cardMemberId = (participant: CallParticipantView) =>
    viewer === "member" && participant.kind === "member" ? participant.memberId : null;

  const guestCards = $derived(viewer === "member" && relationships?.enabled ? relationships : null);

  const cardOpened = (kind: "member" | "guest") => {
    if (relationships === undefined) return;

    analytics.capture("call_person_card_opened", { call_id: relationships.callId, kind });
  };
</script>

{#snippet identity(participant: CallParticipantView, labels: readonly string[])}
  <TileAvatar {participant} sizes="24px" class="size-6 shrink-0" />

  <span class="flex min-w-0 flex-1 items-baseline gap-1.5">
    <span class="truncate text-[13px] font-medium" title={participant.name}>
      {participant.name}
    </span>

    {#if labels.length > 0}
      <span class="shrink-0 text-[11px] font-medium text-muted-foreground">
        {labels.join(" · ")}
      </span>
    {/if}
  </span>
{/snippet}

{#if participants.length === 0}
  <p class="px-6 pt-10 text-center text-[13px] text-muted-foreground">
    {m.calls_panel_people_empty()}
  </p>
{:else}
  <ul class="flex flex-col py-1.5" aria-label={m.calls_panel_people_label({ noun: callNoun() })}>
    {#each participants as participant (participant.identity)}
      {@const pinned = participant.identity === pinnedIdentity}
      {@const labels = labelsFor(participant)}
      {@const memberId = cardMemberId(participant)}
      {@const voices = voicesOf(participant.identity)}
      {@const numbers = liveVoiceNumbers(voices)}
      {@const faces = oneFacePerPerson(voices)}
      <li class="flex h-10 items-center gap-2.5 pl-3 pr-1.5">
        {#if memberId}
          <PeoplePersonCard {memberId} name={participant.name} onopen={() => cardOpened("member")}>
            {@render identity(participant, labels)}
          </PeoplePersonCard>
        {:else if guestCards && participant.kind === "guest"}
          <GuestPersonCard
            identity={participant.identity}
            name={participant.name}
            relationships={guestCards}
            onopen={() => cardOpened("guest")}
          >
            {@render identity(participant, labels)}
          </GuestPersonCard>
        {:else}
          <div class="flex min-w-0 flex-1 items-center gap-2.5">
            {@render identity(participant, labels)}
          </div>
        {/if}

        <div class="flex shrink-0 items-center text-muted-foreground">
          <span class={GLYPH}>
            {#if participant.micEnabled}
              <Mic aria-label={m.calls_panel_people_mic_on()} />
            {:else}
              <MicOff aria-label={m.calls_panel_people_mic_off()} />
            {/if}
          </span>

          <span class={GLYPH}>
            {#if participant.camEnabled}
              <Video aria-label={m.calls_panel_people_camera_on()} />
            {:else}
              <VideoOff aria-label={m.calls_panel_people_camera_off()} />
            {/if}
          </span>

          <Tooltip.Root delayDuration={800}>
            <Tooltip.Trigger>
              {#snippet child({ props })}
                <Button
                  {...props}
                  variant="ghost"
                  size="icon"
                  aria-label={pinned
                    ? m.calls_panel_people_unpin_name({ name: participant.name })
                    : m.calls_panel_people_pin_name({ name: participant.name })}
                  aria-pressed={pinned}
                  class={cn(
                    "size-7 rounded-md [&_svg]:size-3.5",
                    pinned
                      ? "text-brand-600 hover:text-brand-700 dark:text-brand-300 dark:hover:text-brand-300"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  onclick={() => onPin(pinned ? null : participant.identity)}
                >
                  <Pin class={cn(pinned && "fill-current")} />
                </Button>
              {/snippet}
            </Tooltip.Trigger>
            <Tooltip.Content>
              {pinned ? m.calls_panel_people_unpin() : m.calls_panel_people_pin()}
            </Tooltip.Content>
          </Tooltip.Root>
        </div>
      </li>
      {#if faces.length >= GROUPED_MIN || (participant.roomDevice && faces.length > 0)}
        <li class="pb-1 pl-[2.125rem]">
          <ul
            class="flex flex-col"
            aria-label={m.calls_room_grouped_voices({ name: participant.name })}
          >
            {#each faces as voice (voice.voiceIdentity)}
              <li class="flex h-8 min-w-0 items-center gap-2 text-[13px]">
                <TileAvatar
                  participant={{
                    identity: voice.voiceIdentity,
                    name: voiceName(voice, numbers),
                    kind: "voice",
                    memberId: voice.memberId,
                    image: null,
                  }}
                  sizes="20px"
                  class="size-5 shrink-0"
                />
                <span class="min-w-0 truncate">{voiceName(voice, numbers)}</span>
                {#if !isNamedVoice(voice)}
                  <span class="min-w-0 shrink truncate text-xs text-muted-foreground">
                    {voice.suggestion
                      ? m.calls_room_might_be({ name: voice.suggestion.name })
                      : m.calls_room_grouped_unnamed()}
                  </span>
                {/if}
              </li>
            {/each}
          </ul>
        </li>
      {/if}
    {/each}
  </ul>
{/if}

{#if inviteCall && postCalls}
  <div class="px-1.5 pb-3 pt-1">
    <Button
      variant="ghost"
      class="h-9 w-full justify-start gap-3.5 px-2.5 text-[13px] font-medium text-muted-foreground hover:text-foreground [&_svg]:size-4"
      onclick={openInvite}
    >
      <UserPlus />
      {m.calls_panel_people_invite()}
    </Button>
  </div>

  {#key inviteSession}
    <InviteToCallDialog bind:open={inviteOpen} call={inviteCall} calls={postCalls} />
  {/key}
{/if}
