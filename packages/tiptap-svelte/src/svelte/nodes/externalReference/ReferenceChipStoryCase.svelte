<script lang="ts">
  import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { ReferenceMemberFixture } from "./connectorRecordFixtures";
  import type { ReferenceStoryMode } from "./referenceStoryFixtures";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext, untrack } from "svelte";
  import { setExternalReferenceAdapter } from "./adapter";
  import { referenceZeroContext } from "./connectorRecordFixtures";
  import ReferenceChip from "./ReferenceChip.svelte";
  import { createReferenceStoryAdapter, referenceStoryZero } from "./referenceStoryFixtures";

  interface Props {
    mode: ReferenceStoryMode;
    attrs: ExternalReferenceAttrs;
    details: ExternalReferenceDetails;
    members?: readonly ReferenceMemberFixture[];
    editable?: boolean;
  }

  const { mode, attrs, details, members, editable = false }: Props = $props();

  setExternalReferenceAdapter(
    createReferenceStoryAdapter(
      untrack(() => mode),
      untrack(() => details),
    ),
  );
  setContext(
    ZERO_CONTEXT_KEY,
    referenceZeroContext(() => referenceStoryZero(mode, details, members)),
  );
</script>

<div class="flex flex-col gap-2">
  <p>
    Inline in a sentence:
    <ReferenceChip {attrs} {editable} onAction={editable ? () => undefined : undefined} />
    and the text keeps going.
  </p>
  <div class="flex items-center gap-2 text-sm text-muted-foreground">
    Compact:
    <ReferenceChip {attrs} size="compact" />
  </div>
</div>
