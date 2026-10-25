<script module lang="ts">
  export type ExternalPromiseStoryScenario = "owner" | "card" | "peek";
</script>

<script lang="ts">
  import type { ChatStoryMutate } from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import ExternalPromiseItem from "./ExternalPromiseItem.svelte";
  import ExternalPromiseRow from "./ExternalPromiseRow.svelte";
  import {
    PERSON_STORY_NOW,
    personViewFor,
    STORY_AUDIENCE,
    STORY_PROBABLE_PROMISES,
    STORY_PROMISES,
  } from "./personStoryFixtures";

  interface Props {
    scenario?: ExternalPromiseStoryScenario;
    probable?: boolean;
    failActions?: boolean;
    theme?: StoryTheme;
  }

  const { scenario = "owner", probable = false, failActions = false, theme }: Props = $props();

  const promises = $derived(probable ? STORY_PROBABLE_PROMISES : STORY_PROMISES);

  const mutate: ChatStoryMutate = () =>
    failActions ? Promise.reject(new Error("The sync connection dropped")) : Promise.resolve();
</script>

<ChatStoryProvider viewFor={personViewFor("ready")} {mutate} {theme} width="column">
  <ul class="flex w-full max-w-sm flex-col gap-2 px-4 py-6">
    {#each promises as promise (promise.id)}
      <li>
        {#if scenario === "owner"}
          <ExternalPromiseItem {promise} now={PERSON_STORY_NOW} audience={STORY_AUDIENCE} />
        {:else}
          <ExternalPromiseRow {promise} now={PERSON_STORY_NOW} peek={scenario === "peek"} />
        {/if}
      </li>
    {/each}
  </ul>
</ChatStoryProvider>
