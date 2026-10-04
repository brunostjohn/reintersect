<script lang="ts">
  import type { ReferenceStoryMode } from "./referenceStoryFixtures";
  import { untrack } from "svelte";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { setExternalReferenceAdapter } from "./adapter";
  import { referenceFixtureData } from "./connectorRecordFixtures";
  import { setReferenceDataAdapter } from "./dataAdapter";
  import ExternalReferenceNode from "./ExternalReferenceNode.svelte";
  import { GITHUB_STORY_RUN } from "./GithubStoryFixtures";
  import ReferenceCard from "./ReferenceCard.svelte";
  import { createReferenceStoryAdapter, referenceStoryZero } from "./referenceStoryFixtures";

  interface Props {
    mode: ReferenceStoryMode;
  }

  const { mode }: Props = $props();

  const attrs = {
    provider: "github",
    identifier: GITHUB_STORY_RUN.identifier,
    url: GITHUB_STORY_RUN.url,
    title: "Deploy dashboard #4821",
  } as const;

  setRichContentInteractive(() => true);
  setExternalReferenceAdapter(
    createReferenceStoryAdapter(
      untrack(() => mode),
      GITHUB_STORY_RUN,
    ),
  );
  setReferenceDataAdapter(referenceFixtureData(() => referenceStoryZero(mode, GITHUB_STORY_RUN)));
</script>

<div class="flex max-w-full flex-col gap-8 p-4 text-foreground">
  <p>
    Deploy went through:
    <ExternalReferenceNode {...attrs} />
  </p>
  <div
    class="w-[440px] max-w-full rounded-xl border border-card-foreground/15 bg-primary-foreground shadow-lg"
  >
    <ReferenceCard {attrs} />
  </div>
</div>
