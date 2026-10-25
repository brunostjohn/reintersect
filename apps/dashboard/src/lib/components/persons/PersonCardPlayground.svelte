<script module lang="ts">
  import type { PersonCardPhase } from "./types";

  export type PersonCardStoryScenario =
    | "full"
    | "probable"
    | "merge"
    | "forgotten"
    | "member"
    | "fewMeetings"
    | "loading"
    | "failed"
    | "missing"
    | "connected";

  const PHASES: Partial<Record<PersonCardStoryScenario, PersonCardPhase>> = {
    loading: "loading",
    failed: "failed",
    missing: "missing",
  };
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { PersonStoryLoad } from "./personStoryFixtures";
  import { untrack } from "svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { MEMBER_CARD_SURFACE_CLASS } from "$lib/components/identity/memberCard";
  import PersonCard from "./PersonCard.svelte";
  import PersonCardActions from "./PersonCardActions.svelte";
  import PersonCardTrigger from "./PersonCardTrigger.svelte";
  import { PersonCardHolds } from "./personCardHolds.svelte";
  import {
    PERSON_STORY_NOW,
    personViewFor,
    STORY_AUDIENCE,
    STORY_MERGES,
    STORY_PRIYA_MEMBER,
    STORY_PROBABLE_PROMISES,
    STORY_PROBABLE_SEAT_WAIT,
    STORY_PROMISES,
    STORY_SAM,
    STORY_WAITS,
    storyEncounters,
  } from "./personStoryFixtures";

  interface Props {
    scenario?: PersonCardStoryScenario;
    load?: PersonStoryLoad;
    theme?: StoryTheme;
  }

  const { scenario = "full", load = "ready", theme }: Props = $props();

  const holds = new PersonCardHolds();

  let forgotten = $state(untrack(() => scenario === "forgotten"));

  const phase = $derived(PHASES[scenario] ?? "ready");
  const person = $derived(scenario === "member" ? STORY_PRIYA_MEMBER : STORY_SAM);
  const merges = $derived(scenario === "merge" ? STORY_MERGES : []);
  const withItems = $derived(
    scenario === "full" || scenario === "merge" || scenario === "probable",
  );
  const waits = $derived(scenario === "probable" ? [STORY_PROBABLE_SEAT_WAIT] : STORY_WAITS);
  const promises = $derived(scenario === "probable" ? STORY_PROBABLE_PROMISES : STORY_PROMISES);
  const encounters = $derived(storyEncounters(scenario === "fewMeetings" ? 3 : 9));
</script>

<ChatStoryProvider viewFor={personViewFor(load)} {theme} width="column">
  <div class="flex min-h-[40rem] items-start px-4 py-6">
    {#if scenario === "connected"}
      <p class="text-[13px] leading-5 text-foreground">
        <PersonCardTrigger
          personId={STORY_SAM.personId}
          name={STORY_SAM.name}
          context={{ audience: STORY_AUDIENCE, waits: STORY_WAITS, encounters }}
          class="font-medium"
        >
          {STORY_SAM.name}
        </PersonCardTrigger>
      </p>
    {:else}
      <div class={MEMBER_CARD_SURFACE_CLASS}>
        <PersonCard
          {phase}
          person={phase === "ready" ? person : undefined}
          {merges}
          waits={withItems ? waits : []}
          promises={withItems ? promises : []}
          {encounters}
          now={PERSON_STORY_NOW}
          {holds}
          onretry={() => undefined}
        >
          {#snippet actions(current)}
            <PersonCardActions person={current} audience={STORY_AUDIENCE} {holds} bind:forgotten />
          {/snippet}
        </PersonCard>
      </div>
    {/if}
  </div>
</ChatStoryProvider>
