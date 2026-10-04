<script lang="ts">
  import type { WebReferenceDetails } from "@reintersect/effect/schema";
  import type { ReferenceStoryMode } from "./referenceStoryFixtures";
  import { untrack } from "svelte";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { setExternalReferenceAdapter } from "./adapter";
  import { referenceFixtureData } from "./connectorRecordFixtures";
  import { setReferenceDataAdapter } from "./dataAdapter";
  import ReferenceCard from "./ReferenceCard.svelte";
  import { createReferenceStoryAdapter, referenceStoryZero } from "./referenceStoryFixtures";

  interface Props {
    mode: ReferenceStoryMode;
    details: WebReferenceDetails;
  }

  const { mode, details }: Props = $props();

  const attrs = $derived({
    provider: "web" as const,
    identifier: details.identifier,
    url: details.url,
    title: null,
  });

  setRichContentInteractive(() => true);
  setExternalReferenceAdapter(
    createReferenceStoryAdapter(
      untrack(() => mode),
      untrack(() => details),
    ),
  );
  setReferenceDataAdapter(referenceFixtureData(() => referenceStoryZero(mode, details)));
</script>

<div class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-foreground shadow-lg">
  <ReferenceCard {attrs} />
</div>
