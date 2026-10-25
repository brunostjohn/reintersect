<script module lang="ts">
  export type PaneHeaderWaitsScenario = "externalOnly" | "withMember" | "answered";
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { PANE_CARDS } from "$lib/components/circleChat/corrections/correctionStoryFixtures";
  import { KAI } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
  import { withExternalWaitAuthors } from "$lib/components/persons/personCardView";
  import {
    personViewFor,
    STORY_PROCUREMENT_WAIT,
    STORY_SEAT_WAIT,
  } from "$lib/components/persons/personStoryFixtures";
  import PaneHeaderFull from "./PaneHeaderFull.svelte";

  interface Props {
    scenario?: PaneHeaderWaitsScenario;
    theme?: StoryTheme;
  }

  const { scenario = "externalOnly", theme }: Props = $props();

  const waits = [STORY_SEAT_WAIT, STORY_PROCUREMENT_WAIT];
  const answered = $derived(scenario === "answered");
  const waitingStatus = {
    ...PANE_CARDS.doing.status,
    phase: "waiting" as const,
    label: null,
    circleStatusId: null,
    changedAt: PANE_CARDS.doing.status.changedAt - 60 * 60_000,
    waitingOn: withExternalWaitAuthors([], [STORY_SEAT_WAIT]),
  };
  const answeredStatus = {
    ...PANE_CARDS.doing.status,
    phase: "discussing" as const,
    label: null,
    circleStatusId: null,
    waitingOn: [],
  };
  const card = $derived({
    ...PANE_CARDS.doing,
    status: answered
      ? answeredStatus
      : {
          ...PANE_CARDS.doing.status,
          phase: "waiting" as const,
          label: null,
          circleStatusId: null,
          waitingOn: withExternalWaitAuthors(scenario === "withMember" ? [KAI] : [], waits),
        },
    externalWaits: answered ? [] : waits,
  });
  const history = $derived(
    answered
      ? [
          { id: "change-answered", previousPhase: "waiting" as const, status: answeredStatus },
          { id: "change-waiting", previousPhase: "discussing" as const, status: waitingStatus },
        ]
      : [],
  );
  const noop = () => undefined;
</script>

{#snippet nothing()}
  <span hidden></span>
{/snippet}

<ChatStoryProvider viewFor={personViewFor("ready")} {theme} width="column">
  <div class="flex w-full max-w-md min-w-0 flex-col gap-3 px-4 py-6">
    <PaneHeaderFull
      {card}
      {history}
      agreement={null}
      decision={null}
      decisionJump={null}
      post={undefined}
      teamSlug="launch"
      placement="side"
      renaming={false}
      actionsPending={false}
      writable={false}
      closeButton={nothing}
      menu={nothing}
      anchor={noop}
      onrename={noop}
      onrenamed={noop}
      onjump={noop}
    />
  </div>
</ChatStoryProvider>
