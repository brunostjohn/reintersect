<script module lang="ts">
  export type ExternalWaitStoryScenario = "pane" | "people" | "statusChip";
</script>

<script lang="ts">
  import type { ChatStoryMutate } from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import type { PanePerson } from "$lib/components/circleChat/pane/paneRows";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { Array } from "effect";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import PanePeople from "$lib/components/circleChat/pane/PanePeople.svelte";
  import { withWaitingAuthors } from "$lib/components/circleChat/pane/paneRows";
  import {
    ADA,
    KAI,
    MIRA,
    status,
  } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
  import StatusChip from "$lib/components/circleChat/primitives/StatusChip.svelte";
  import ExternalWaitChip from "./ExternalWaitChip.svelte";
  import { externalWaitAuthor, withExternalWaitAuthors } from "./personCardView";
  import {
    personViewFor,
    STORY_AUDIENCE,
    STORY_PROBABLE_SEAT_WAIT,
    STORY_PROCUREMENT_WAIT,
    STORY_SEAT_WAIT,
  } from "./personStoryFixtures";

  interface Props {
    scenario?: ExternalWaitStoryScenario;
    withMember?: boolean;
    probable?: boolean;
    failActions?: boolean;
    theme?: StoryTheme;
  }

  const {
    scenario = "pane",
    withMember = false,
    probable = false,
    failActions = false,
    theme,
  }: Props = $props();

  const mutate: ChatStoryMutate = () =>
    failActions ? Promise.reject(new Error("The sync connection dropped")) : Promise.resolve();

  const seatWait = $derived(probable ? STORY_PROBABLE_SEAT_WAIT : STORY_SEAT_WAIT);
  const waits = $derived(withMember ? [seatWait] : [seatWait, STORY_PROCUREMENT_WAIT]);
  const leadWait = $derived(withMember ? undefined : seatWait);
  const moreWaits = $derived(withMember ? waits : waits.slice(1));
  const people = $derived(
    withWaitingAuthors(
      Array.map(
        [ADA, KAI, MIRA],
        (author, index): PanePerson => ({
          author,
          waiting: withMember && index === 1,
          started: index === 0,
        }),
      ),
      Array.map(waits, externalWaitAuthor),
    ),
  );
  const externalStatus = $derived(
    status({
      phase: "waiting",
      waitingOn: withExternalWaitAuthors(withMember ? [KAI] : [], waits),
    }),
  );
  const context = $derived({ audience: STORY_AUDIENCE, waits });
</script>

<ChatStoryProvider viewFor={personViewFor("ready")} {mutate} {theme} width="column">
  <div class="flex min-h-[34rem] flex-col items-start gap-3 px-4 py-6">
    {#if scenario === "pane"}
      <div class="flex w-full max-w-md min-w-0 flex-col gap-2">
        <div class="flex min-h-7 min-w-0 items-center gap-1">
          {#if leadWait}
            <ExternalWaitChip wait={leadWait} audience={STORY_AUDIENCE} />
          {:else}
            <StatusChip status={status({ phase: "waiting", waitingOn: [KAI] })} size="row" />
          {/if}
          <PanePeople {people} {context} class="ms-auto" />
        </div>
        <div class="flex min-w-0 flex-wrap items-center gap-x-3">
          {#each moreWaits as wait (wait.id)}
            <ExternalWaitChip {wait} audience={STORY_AUDIENCE} />
          {/each}
        </div>
      </div>
    {:else if scenario === "people"}
      <PanePeople {people} {context} />
    {:else}
      <div class="flex flex-col gap-2">
        <StatusChip status={externalStatus} size="row" />
        <StatusChip status={externalStatus} size="line" />
        <StatusChip status={externalStatus} size="card" />
      </div>
    {/if}
  </div>
</ChatStoryProvider>
