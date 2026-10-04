<script lang="ts">
  import type { ReferenceDisplay } from "@reintersect/tiptap/isomorphic";
  import type { ReferenceStoryMode } from "#svelte/nodes/externalReference/referenceStoryFixtures.ts";
  import { untrack } from "svelte";
  import { setExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import {
    referenceFixtureData,
    WEB_DETAILS_HERO,
  } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import { setReferenceDataAdapter } from "#svelte/nodes/externalReference/dataAdapter.ts";
  import {
    createReferenceStoryAdapter,
    referenceStoryZero,
  } from "#svelte/nodes/externalReference/referenceStoryFixtures.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import ReferencePasteMenu from "./ReferencePasteMenu.svelte";
  import ReferencePasteSheet from "./ReferencePasteSheet.svelte";

  interface Props {
    mode: ReferenceStoryMode | "unresolved";
    sheet?: boolean;
    preferred?: ReferenceDisplay;
  }

  const { mode, sheet = false, preferred }: Props = $props();

  const attrs = {
    provider: "web",
    identifier: WEB_DETAILS_HERO.identifier,
    url: WEB_DETAILS_HERO.url,
    title: null,
  } as const;
  const storyMode = untrack(() => (mode === "unresolved" ? "fetching" : mode));

  let outcome = $state("");

  setRichContentInteractive(() => true);
  setExternalReferenceAdapter(createReferenceStoryAdapter(storyMode, WEB_DETAILS_HERO));
  setReferenceDataAdapter(
    referenceFixtureData(() => referenceStoryZero(storyMode, WEB_DETAILS_HERO)),
  );

  const menuAttrs = $derived(mode === "unresolved" ? undefined : attrs);
  const onChoose = (display: string, method: string) => {
    outcome = `Chose ${display} with the ${method}`;
  };
  const onDismiss = (method: string) => {
    outcome = `Dismissed with ${method}`;
  };
</script>

<div class="flex max-w-full flex-col gap-3 p-4 text-foreground">
  {#if sheet}
    <ReferencePasteSheet attrs={menuAttrs} {onChoose} {onDismiss} />
  {:else}
    <ReferencePasteMenu attrs={menuAttrs} {preferred} {onChoose} {onDismiss} />
  {/if}
  <p role="status" class="text-sm text-muted-foreground">{outcome || "Nothing chosen yet"}</p>
</div>
