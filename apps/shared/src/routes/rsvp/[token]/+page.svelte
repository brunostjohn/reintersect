<script lang="ts">
  import type { RsvpChoice } from "$lib/rsvp";
  import type { PageProps } from "./$types";
  import GuestRecapFrame from "@reintersect/recap-svelte/components/GuestRecapFrame";
  import { onMount } from "svelte";
  import { MetaTags } from "svelte-meta-tags";
  import { enhance } from "$app/forms";
  import { replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import RsvpChoices from "$lib/RsvpChoices.svelte";
  import RsvpClosed from "$lib/RsvpClosed.svelte";
  import RsvpHeader from "$lib/RsvpHeader.svelte";
  import RsvpOutcome from "$lib/RsvpOutcome.svelte";
  import { answerFromLink, isRsvpChoice } from "$lib/rsvp";
  import WorkspaceBanner from "$lib/workspaceBanner/WorkspaceBanner.svelte";

  const { data, form }: PageProps = $props();

  let pending = $state<RsvpChoice | null>(null);
  let answerForm = $state<HTMLFormElement | null>(null);

  const answer = $derived(form?.answer ?? data.invite.answer);
  const closed = $derived(form?.closed ?? data.invite.closed);
  const failed = $derived(form?.failed === true && pending === null);

  const submitChoice = (choice: RsvpChoice) => {
    const submitter = answerForm?.querySelector<HTMLButtonElement>(`button[value="${choice}"]`);

    answerForm?.requestSubmit(submitter ?? null);
  };

  onMount(() => {
    const frame = requestAnimationFrame(() =>
      answerFromLink({
        url: page.url,
        open: closed === null,
        submit: submitChoice,
        strip: (url) => replaceState(url, page.state),
      }),
    );

    return () => cancelAnimationFrame(frame);
  });
</script>

<MetaTags {...data.meta} />

<WorkspaceBanner surface="rsvp" token={page.params.token ?? ""} />

<GuestRecapFrame>
  <div class="mx-auto flex w-full max-w-screen-xl flex-1 flex-col px-4 sm:px-6 lg:px-8">
    <section
      class="my-auto flex w-full max-w-xl flex-col py-12 sm:py-20"
      aria-labelledby="rsvp-title"
    >
      <RsvpHeader invite={data.invite} />

      {#if closed === null}
        <form
          bind:this={answerForm}
          method="POST"
          action="?/record"
          class="mt-10 sm:mt-12"
          use:enhance={({ submitter }) => {
            const choice = submitter?.getAttribute("value");

            pending = isRsvpChoice(choice) ? choice : null;

            return async ({ update }) => {
              await update({ invalidateAll: false });
              pending = null;
            };
          }}
        >
          <RsvpChoices {answer} {pending} />
        </form>
        <RsvpOutcome {answer} {failed} joinUrl={data.joinUrl} calendar={data.calendar} />
      {:else}
        <RsvpClosed reason={closed} inviterName={data.invite.inviter.name} joinUrl={data.joinUrl} />
      {/if}
    </section>
  </div>
</GuestRecapFrame>
