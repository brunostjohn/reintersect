<script lang="ts">
  import type { CallClip, CallClipIdentity } from "@reintersect/tiptap/isomorphic";
  import type { JSONContent } from "@tiptap/core";
  import {
    callClipFallbackContent,
    callClipRichContent,
    documentNode,
  } from "@reintersect/tiptap/isomorphic";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { Option } from "effect";
  import { setContext, untrack } from "svelte";
  import { createTiptap } from "#svelte/editor/createTiptap.svelte.ts";
  import Tiptap from "#svelte/editor/Tiptap.svelte";
  import { setExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import {
    REINTERSECT_CALL_MOMENT_DETAILS,
    REINTERSECT_CALL_ROW,
    REINTERSECT_CALL_SEGMENT_ROW,
    referenceZeroContext,
  } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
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
  setContext(
    ZERO_CONTEXT_KEY,
    referenceZeroContext(() => ({
      ...referenceStoryZero("ready", REINTERSECT_CALL_MOMENT_DETAILS),
      reintersectRows: {
        "calls.reference": REINTERSECT_CALL_ROW,
        "callRecap.transcriptSegment": REINTERSECT_CALL_SEGMENT_ROW,
      },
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
