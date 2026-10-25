<script lang="ts">
  import type { PaneDisplay } from "$lib/components/replica/types";
  import type { PersonId, StoryMessage, StoryPerson } from "$lib/story/types";
  import { easeOut, revealStyle } from "$lib/components/replica/machine/motion";
  import DecisionCard from "$lib/components/replica/pane/DecisionCard.svelte";
  import { openingMessage } from "$lib/components/replica/pane/messages";
  import PaneComposer from "$lib/components/replica/pane/PaneComposer.svelte";
  import PaneDay from "$lib/components/replica/pane/PaneDay.svelte";
  import PaneHeader from "$lib/components/replica/pane/PaneHeader.svelte";
  import PaneMessage from "$lib/components/replica/pane/PaneMessage.svelte";
  import PaneOpening from "$lib/components/replica/pane/PaneOpening.svelte";
  import PaneStatusEvent from "$lib/components/replica/pane/PaneStatusEvent.svelte";
  import ProvenanceSources from "$lib/components/replica/pane/ProvenanceSources.svelte";
  import { DEFAULT_VIEWER } from "$lib/components/replica/shell/shell";
  import { TARGETS } from "$lib/components/replica/targets";
  import { DAY_LABELS, DECISION, PANE_THREADS } from "$lib/story/fixtures";

  interface Props {
    display: PaneDisplay;
    people: readonly StoryPerson[];
    compact: boolean;
    viewer?: PersonId;
  }

  const { display, people, compact, viewer }: Props = $props();

  const decision = $derived(display.decision);
  const openingDay = $derived(
    display.conversation.circle === "data" ? DAY_LABELS.tuesday : DAY_LABELS.yesterday,
  );
  const drawer = $derived(compact && decision !== null ? easeOut(decision.provenance) : 0);
  const thread = $derived(PANE_THREADS[display.conversation.id] ?? null);
  const opening = $derived(openingMessage(display.conversation.id));

  const groupedAfter = (message: StoryMessage, previous: StoryMessage | undefined) =>
    previous !== undefined &&
    message.replyTo === undefined &&
    previous.author.kind === "person" &&
    message.author.kind === "person" &&
    previous.author.person === message.author.person;
</script>

{#snippet replies(messages: readonly StoryMessage[], before: StoryMessage | undefined)}
  {#each messages as message, index (message.id)}
    <PaneMessage
      {message}
      grouped={groupedAfter(message, index === 0 ? before : messages[index - 1])}
      viewer={viewer ?? DEFAULT_VIEWER}
    />
  {/each}
{/snippet}

<section
  class="relative flex h-full min-h-0 w-full min-w-0 flex-col bg-background"
  style={revealStyle({ progress: display.progress, shiftX: 16 })}
  data-demo={TARGETS.pane}
>
  <PaneHeader
    conversation={display.conversation}
    phase={display.phase}
    decision={decision === null ? null : DECISION}
    {people}
    {compact}
  />

  <div class="relative min-h-0 flex-1 overflow-x-visible overflow-y-clip">
    <div class="flex h-full flex-col justify-end pb-3">
      <PaneDay label={openingDay} />
      <PaneOpening conversation={display.conversation.id} />

      {#if thread}
        {@render replies(thread.earlier, opening)}
        <PaneDay label={DAY_LABELS.today} />
        {@render replies(thread.today, undefined)}
      {/if}

      {#if decision !== null}
        <div style={revealStyle({ progress: decision.progress, rise: 6, blur: 2 })}>
          {#if !thread}
            <PaneDay label={DAY_LABELS.today} />
          {/if}
          <div class="px-4 py-1.5">
            <PaneStatusEvent phase="decided" label="Moved to Decided" time={DECISION.eventTime} />

            <DecisionCard
              decision={DECISION}
              expanded={decision.expanded}
              provenance={decision.provenance}
              highlight={decision.highlight}
              {compact}
              {viewer}
              conversationTitle={display.conversation.title}
              class="ms-11 mt-1"
            />
          </div>
        </div>
      {/if}
    </div>
  </div>

  <PaneComposer />

  {#if drawer > 0}
    <div class="absolute inset-0 z-50 overflow-hidden">
      <div class="absolute inset-0 bg-black/80" style:opacity={drawer}></div>
      <div
        class="absolute inset-x-0 bottom-0 flex h-auto max-h-[90%] flex-col overflow-hidden rounded-t-2xl bg-background"
        style:transform={drawer >= 1 ? undefined : `translateY(${(1 - drawer) * 100}%)`}
        data-demo={TARGETS.provenanceSources}
      >
        <div class="mx-auto mt-4 h-2 w-[100px] shrink-0 rounded-full bg-muted"></div>
        <div class="min-h-0 pb-6 pt-2">
          <ProvenanceSources
            messageId={DECISION.context.citedMessageId}
            conversationTitle={display.conversation.title}
          />
        </div>
      </div>
    </div>
  {/if}
</section>
