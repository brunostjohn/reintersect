<script lang="ts">
  import type { CallClip, CallClipIdentity } from "@reintersect/tiptap/isomorphic";
  import type { JSONContent } from "@tiptap/core";
  import {
    callClipFallbackContent,
    callClipRichContent,
    documentNode,
  } from "@reintersect/tiptap/isomorphic";
  import { Option } from "effect";
  import { untrack } from "svelte";
  import { createTiptap } from "#svelte/editor/createTiptap.svelte.ts";
  import Tiptap from "#svelte/editor/Tiptap.svelte";
  import { setExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import {
    REINTERSECT_CALL_DATA,
    REINTERSECT_CALL_MOMENT_DATA,
    REINTERSECT_CALL_MOMENT_DETAILS,
    referenceFixtureData,
  } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import { setReferenceDataAdapter } from "#svelte/nodes/externalReference/dataAdapter.ts";
  import {
    createReferenceStoryAdapter,
    referenceStoryZero,
  } from "#svelte/nodes/externalReference/referenceStoryFixtures.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";

  interface Props {
    clip: CallClip;
    identity: CallClipIdentity;
    access: boolean;
    quotes?: boolean;
  }

  const { clip, identity, access, quotes = true }: Props = $props();

  const support = untrack(() => ({
    quote: quotes,
    blockquote: true,
    externalReference: true,
    link: true,
  }));

  const content = untrack((): readonly JSONContent[] =>
    access
      ? Option.getOrElse(callClipRichContent({ clip, identity, support }), () =>
          callClipFallbackContent({ clip, support }),
        )
      : callClipFallbackContent({ clip, support }),
  );

  setRichContentInteractive(() => true);
  setExternalReferenceAdapter(
    createReferenceStoryAdapter("ready", REINTERSECT_CALL_MOMENT_DETAILS),
  );
  setReferenceDataAdapter(
    referenceFixtureData(() => ({
      ...referenceStoryZero("ready", REINTERSECT_CALL_MOMENT_DETAILS),
      reintersect: { call: REINTERSECT_CALL_DATA, callMoment: REINTERSECT_CALL_MOMENT_DATA },
    })),
  );

  const tiptap = createTiptap({
    type: "comments",
    content: documentNode([...content, { type: "paragraph" }]),
  });
</script>

<div class="w-[560px] max-w-full rounded-lg border bg-background p-4 text-foreground">
  <Tiptap controller={tiptap} disableDragHandle />
</div>
