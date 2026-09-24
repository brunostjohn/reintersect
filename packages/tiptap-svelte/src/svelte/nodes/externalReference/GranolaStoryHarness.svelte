<script lang="ts">
  import type { GranolaReferenceDetails } from "@reintersect/effect/schema";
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
    GRANOLA_STORY_MEMBERS,
    GRANOLA_STORY_NOTE,
    referenceStoryZero,
  } from "./referenceStoryFixtures";

  interface Props {
    mode: ReferenceStoryMode;
    note?: Partial<GranolaReferenceDetails>;
  }

  const { mode, note: overrides }: Props = $props();

  const note = untrack(() => ({ ...GRANOLA_STORY_NOTE, ...overrides }));

  const attrs = {
    provider: "granola",
    identifier: GRANOLA_STORY_NOTE.identifier,
    url: GRANOLA_STORY_NOTE.url,
    title: "Weekly product sync",
  } as const;

  setRichContentInteractive(() => true);
  setExternalReferenceAdapter(
    createReferenceStoryAdapter(
      untrack(() => mode),
      note,
    ),
  );
  setContext(
    ZERO_CONTEXT_KEY,
    referenceZeroContext(() => referenceStoryZero(mode, note, GRANOLA_STORY_MEMBERS)),
  );
</script>

<div class="flex max-w-full flex-col gap-8 p-4 text-foreground">
  <p>
    Notes from this morning:
    <ExternalReferenceNode {...attrs} />
  </p>
  <div
    class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-foreground shadow-lg"
  >
    <ReferenceCard {attrs} />
  </div>
</div>
