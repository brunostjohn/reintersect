<script lang="ts">
  import type { PersonCardHolds } from "./personCardHolds.svelte";
  import type { PersonCardAudience, PersonCardPerson } from "./types";
  import Merge from "@lucide/svelte/icons/merge";
  import MicOff from "@lucide/svelte/icons/mic-off";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, buttonVariants } from "@reintersect/ui";
  import { cn } from "@reintersect/ui/utils";
  import { mutators } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroMutation } from "$lib/components/zero";
  import { PERSON_CARD_GHOST_CLASS } from "./personCardStyles";
  import WhosThisPicker from "./WhosThisPicker.svelte";

  interface Props {
    person: PersonCardPerson;
    audience: PersonCardAudience;
    holds?: PersonCardHolds;
    forgotten?: boolean;
  }

  let { person, audience, holds, forgotten = $bindable(false) }: Props = $props();

  const auth = useAuthContext();

  const forget = useZeroMutation(() => ({
    mutator: mutators.people.forgetVoice,
    settlement: "authoritative",
    errorMessage: m.people_card_forget_failed(),
    onSuccess: () => {
      forgotten = true;
      confirming = false;
      holds?.set("forget", false);
    },
  }));

  let mergeAnchor = $state<HTMLButtonElement | null>(null);
  let merging = $state(false);
  let confirming = $state(false);

  const canForget = $derived(
    person.kind === "external" || (person.memberId !== null && person.memberId === auth.memberId),
  );

  const setMerging = (next: boolean) => {
    merging = next;
    holds?.set("merge", next);
  };

  const setConfirming = (next: boolean) => {
    confirming = next || forget.isPending;
    holds?.set("forget", confirming);
  };
</script>

<div class="flex flex-col gap-1 border-t border-border/60 px-3 py-2" data-person-card-actions="">
  {#if forgotten}
    <p class="py-1 text-xs leading-4 text-muted-foreground" role="status">
      {m.people_card_voice_forgotten()}
    </p>
  {/if}

  <div class="-ml-2 flex flex-wrap items-center">
    {#if audience !== null}
      <button
        bind:this={mergeAnchor}
        type="button"
        class={cn(PERSON_CARD_GHOST_CLASS, "text-foreground/80")}
        aria-haspopup="dialog"
        onclick={() => setMerging(true)}
      >
        <Merge class="size-3.5" aria-hidden="true" />
        {m.people_card_merge_with()}
      </button>
    {/if}
    {#if canForget && !forgotten}
      <button
        type="button"
        class={cn(PERSON_CARD_GHOST_CLASS, "text-foreground/80")}
        aria-haspopup="dialog"
        onclick={() => setConfirming(true)}
        data-person-card-forget=""
      >
        <MicOff class="size-3.5" aria-hidden="true" />
        {m.people_card_forget_voice()}
      </button>
    {/if}
  </div>
</div>

{#if audience !== null}
  <WhosThisPicker
    open={merging}
    anchor={mergeAnchor}
    {audience}
    action={{ kind: "merge", personId: person.personId, name: person.name }}
    onclose={() => setMerging(false)}
  />
{/if}

<AlertDialog.Root bind:open={() => confirming, setConfirming}>
  <AlertDialog.Content class="max-w-md">
    <AlertDialog.Header>
      <AlertDialog.Title>{m.people_card_forget_title({ name: person.name })}</AlertDialog.Title>
      <AlertDialog.Description>
        {m.people_card_forget_body({ name: person.name })}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={forget.isPending}>
        {#snippet child({ props })}
          <button type="button" {...props} disabled={forget.isPending}>
            {m.common_actions_cancel()}
          </button>
        {/snippet}
      </AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={forget.isPending}
        aria-busy={forget.isPending || undefined}
        onclick={() => void forget.mutate({ personId: person.personId })}
      >
        <MicOff aria-hidden="true" />
        {m.people_card_forget_voice()}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
