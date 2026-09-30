<script lang="ts">
  import type { RecapCiteContext } from "@reintersect/recap-svelte";
  import type { DebriefLine, DebriefOpenKind } from "./types";
  import Brain from "@lucide/svelte/icons/brain";
  import { m } from "@reintersect/copy/messages";
  import { recapTargetAttributes } from "@reintersect/recap-svelte";
  import DebriefNoteMeta from "./DebriefNoteMeta.svelte";
  import { DEBRIEF_NOTE } from "./debriefNote";

  interface Props {
    line: DebriefLine;
    cite: RecapCiteContext;
    onopen: (kind: DebriefOpenKind) => void;
  }

  const { line, cite, onopen }: Props = $props();
</script>

<div {...recapTargetAttributes(line.target)} class="{DEBRIEF_NOTE} mt-1">
  <p data-recap-text class="text-[13px] leading-5 text-foreground/85 [text-wrap:pretty]">
    <!-- biome-ignore format: the glyph, the screen-reader label and the sentence must stay adjacent -->
    <Brain class="mr-1.5 inline-block size-3.5 align-[-3px] text-muted-foreground" aria-hidden="true" /><span
      data-recap-text-skip
      class="sr-only"
      >{m.common_labels_from_memory()}:
    </span>{line.text}
  </p>
  <DebriefNoteMeta cites={line.cites} {cite} {onopen} />
</div>
