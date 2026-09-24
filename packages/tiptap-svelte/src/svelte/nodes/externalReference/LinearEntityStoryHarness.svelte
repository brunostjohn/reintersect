<script lang="ts">
  import type { ReferenceStoryMode } from "./referenceStoryFixtures";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext, untrack } from "svelte";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { setExternalReferenceAdapter } from "./adapter";
  import { referenceZeroContext } from "./connectorRecordFixtures";
  import ExternalReferenceNode from "./ExternalReferenceNode.svelte";
  import ReferenceCard from "./ReferenceCard.svelte";
  import {
    createReferenceStoryAdapter,
    LINEAR_STORY_CYCLE,
    LINEAR_STORY_PROJECT,
    referenceStoryZero,
  } from "./referenceStoryFixtures";

  interface Props {
    entity: "project" | "cycle";
    mode?: ReferenceStoryMode;
  }

  const { entity, mode = "ready" }: Props = $props();

  const initial = untrack(() => ({ entity, mode }));
  const project = initial.entity === "project";
  const details = project ? LINEAR_STORY_PROJECT : LINEAR_STORY_CYCLE;
  const attrs = {
    provider: "linear",
    identifier: project ? "mobile-reliability-9f2a1c" : "DEMO-12",
    url: details.url ?? "",
    title: project ? "Mobile reliability" : "Composer polish",
  } as const;

  setRichContentInteractive(() => true);
  setExternalReferenceAdapter(createReferenceStoryAdapter(initial.mode, details));
  setContext(
    ZERO_CONTEXT_KEY,
    referenceZeroContext(() => referenceStoryZero(mode, details)),
  );
</script>

<div class="flex max-w-full flex-col gap-8 p-4 text-foreground">
  <p>
    Tracking this in
    <ExternalReferenceNode {...attrs} />
  </p>
  <div
    class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-foreground shadow-lg"
  >
    <ReferenceCard {attrs} />
  </div>
</div>
