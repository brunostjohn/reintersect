<script lang="ts">
  import type { RsvpCalendarLinks, RsvpChoice, RsvpInvite } from "$lib/rsvp";
  import GuestRecapFrame from "@reintersect/recap-svelte/components/GuestRecapFrame";
  import { untrack } from "svelte";
  import RsvpChoices from "$lib/RsvpChoices.svelte";
  import RsvpClosed from "$lib/RsvpClosed.svelte";
  import RsvpHeader from "$lib/RsvpHeader.svelte";
  import RsvpOutcome from "$lib/RsvpOutcome.svelte";
  import { isRsvpChoice } from "$lib/rsvp";

  interface Props {
    invite: RsvpInvite;
    joinUrl: string;
    calendar?: RsvpCalendarLinks | null;
    pending?: RsvpChoice | null;
    failed?: boolean;
  }

  const { invite, joinUrl, calendar = null, pending = null, failed = false }: Props = $props();

  let answer = $state<RsvpChoice | null>(untrack(() => invite.answer));

  const choose = (event: SubmitEvent) => {
    event.preventDefault();

    const choice = event.submitter?.getAttribute("value");

    if (isRsvpChoice(choice)) answer = choice;
  };
</script>

<div class="fixed inset-0 flex flex-col">
  <GuestRecapFrame>
    <div class="mx-auto flex w-full max-w-screen-xl flex-1 flex-col px-4 sm:px-6 lg:px-8">
      <section
        class="my-auto flex w-full max-w-xl flex-col py-12 sm:py-20"
        aria-labelledby="rsvp-title"
      >
        <RsvpHeader {invite} />

        {#if invite.closed === null}
          <form class="mt-10 sm:mt-12" onsubmit={choose}>
            <RsvpChoices {answer} {pending} />
          </form>
          <RsvpOutcome {answer} {failed} {joinUrl} {calendar} />
        {:else}
          <RsvpClosed reason={invite.closed} inviterName={invite.inviter.name} {joinUrl} />
        {/if}
      </section>
    </div>
  </GuestRecapFrame>
</div>
