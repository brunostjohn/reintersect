<script lang="ts">
  import type { ReferenceStoryMode } from "./referenceStoryFixtures";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { REINTERSECT_CONVERSATION_DETAILS, WEB_DETAILS_HERO } from "./connectorRecordFixtures";
  import { GITHUB_STORY_RUN } from "./GithubStoryFixtures";
  import ReferenceChipStoryCase from "./ReferenceChipStoryCase.svelte";
  import { GRANOLA_STORY_MEMBERS, GRANOLA_STORY_NOTE } from "./referenceStoryFixtures";
  import { LINEAR_STORY_ISSUE } from "./storyFixtures";

  interface Props {
    mode: ReferenceStoryMode;
    editable?: boolean;
  }

  const { mode, editable = false }: Props = $props();

  const cases = [
    {
      name: "GitHub",
      details: GITHUB_STORY_RUN,
      attrs: {
        provider: "github",
        identifier: GITHUB_STORY_RUN.identifier,
        url: GITHUB_STORY_RUN.url,
        title: "Deploy dashboard #4821",
      },
    },
    {
      name: "Linear",
      details: LINEAR_STORY_ISSUE,
      attrs: {
        provider: "linear",
        identifier: LINEAR_STORY_ISSUE.identifier,
        url: LINEAR_STORY_ISSUE.url,
        title: "Keep the mobile composer draft",
      },
    },
    {
      name: "Granola",
      details: GRANOLA_STORY_NOTE,
      members: GRANOLA_STORY_MEMBERS,
      attrs: {
        provider: "granola",
        identifier: GRANOLA_STORY_NOTE.identifier,
        url: GRANOLA_STORY_NOTE.url,
        title: "Weekly product sync",
      },
    },
    {
      name: "Web",
      details: WEB_DETAILS_HERO,
      attrs: {
        provider: "web",
        identifier: WEB_DETAILS_HERO.identifier,
        url: WEB_DETAILS_HERO.url,
        title: null,
      },
    },
    {
      name: "Reintersect",
      details: REINTERSECT_CONVERSATION_DETAILS,
      attrs: {
        provider: "reintersect",
        identifier: `post:${REINTERSECT_CONVERSATION_DETAILS.identifier}`,
        url: REINTERSECT_CONVERSATION_DETAILS.url,
        title: "Reference primitive",
      },
    },
  ] as const;

  setRichContentInteractive(() => true);
</script>

<div class="flex max-w-full flex-col gap-6 p-4 text-foreground">
  {#each cases as story (story.name)}
    <section class="flex flex-col gap-2">
      <h3 class="text-xs font-medium text-muted-foreground">{story.name}</h3>
      <ReferenceChipStoryCase
        {mode}
        {editable}
        attrs={story.attrs}
        details={story.details}
        members={"members" in story ? story.members : undefined}
      />
    </section>
  {/each}
</div>
