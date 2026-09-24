<script lang="ts">
  import type { ReferenceStoryMode } from "./referenceStoryFixtures";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext, untrack } from "svelte";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { setExternalReferenceAdapter } from "./adapter";
  import { referenceZeroContext } from "./connectorRecordFixtures";
  import ExternalReferenceNode from "./ExternalReferenceNode.svelte";
  import ReferenceCard from "./ReferenceCard.svelte";
  import { createReferenceStoryAdapter, referenceStoryZero } from "./referenceStoryFixtures";
  import { LINEAR_STORY_ISSUE } from "./storyFixtures";

  interface Props {
    mode: ReferenceStoryMode;
  }

  const { mode }: Props = $props();

  const attrs = {
    provider: "linear",
    identifier: LINEAR_STORY_ISSUE.identifier,
    url: LINEAR_STORY_ISSUE.url,
    title: "Keep the mobile composer draft",
  } as const;

  setRichContentInteractive(() => true);
  setExternalReferenceAdapter(
    createReferenceStoryAdapter(
      untrack(() => mode),
      LINEAR_STORY_ISSUE,
    ),
  );
  setContext(
    ZERO_CONTEXT_KEY,
    referenceZeroContext(() => referenceStoryZero(mode, LINEAR_STORY_ISSUE)),
  );
</script>

<div class="flex max-w-full flex-col gap-8 p-4 text-foreground">
  <p>
    Picking this back up:
    <ExternalReferenceNode {...attrs} />
  </p>
  <div
    class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-foreground shadow-lg"
  >
    <ReferenceCard {attrs} />
  </div>
</div>
