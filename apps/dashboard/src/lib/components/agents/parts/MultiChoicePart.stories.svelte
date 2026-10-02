<script module lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import type { PartByType } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChainItemDetailPlayground from "./ChainItemDetailPlayground.svelte";
  import { multiChoiceFixture, previewOf } from "./chainPreviewFixtures";
  import MultiChoicePart from "./MultiChoicePart.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Multi-choice step",
    component: MultiChoicePart,
  });

  type StoryDetail = "loading" | "error" | TranscriptPart;

  const PART_INDEX = 4;
  const DISCLOSURE_KEY = "choice-1";

  const ANSWERED = multiChoiceFixture("output-available");
  const ANSWERED_PREVIEW = previewOf(ANSWERED, PART_INDEX);
  const ANSWERED_DETAIL = ANSWERED as unknown as TranscriptPart;
  const ASKING_PREVIEW = previewOf(multiChoiceFixture("input-available"), PART_INDEX);
  const STREAMING = multiChoiceFixture("input-streaming");
</script>

{#snippet step(
  part: PartByType<"tool-multiChoice">,
  detail: StoryDetail,
  openKey: string | undefined,
  shimmer: boolean,
)}
  <div class="bg-background mx-auto max-w-xl p-4">
    <ChainItemDetailPlayground {detail} {openKey}>
      <MultiChoicePart
        {part}
        partIndex={PART_INDEX}
        isLast
        {shimmer}
        disclosureKey={DISCLOSURE_KEY}
      />
    </ChainItemDetailPlayground>
  </div>
{/snippet}

<Story name="Streaming" asChild>{@render step(STREAMING, "loading", undefined, true)}</Story>

<Story name="Asking" asChild>{@render step(ASKING_PREVIEW, "loading", undefined, true)}</Story>

<Story name="Answered collapsed" asChild>
  {@render step(ANSWERED_PREVIEW, ANSWERED_DETAIL, undefined, false)}
</Story>

<Story name="Answered expanded" asChild>
  {@render step(ANSWERED_PREVIEW, ANSWERED_DETAIL, DISCLOSURE_KEY, false)}
</Story>

<Story name="Detail loading" asChild>
  {@render step(ANSWERED_PREVIEW, "loading", DISCLOSURE_KEY, false)}
</Story>

<Story name="Detail failed" asChild>
  {@render step(ANSWERED_PREVIEW, "error", DISCLOSURE_KEY, false)}
</Story>

<Story name="Without a detail scope" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <MultiChoicePart part={ANSWERED} partIndex={PART_INDEX} isLast shimmer={false} />
  </div>
</Story>
