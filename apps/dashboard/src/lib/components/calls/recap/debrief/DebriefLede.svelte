<script lang="ts">
  import type { RecapCiteContext } from "@reintersect/recap-svelte";
  import type { DebriefLine, DebriefOpenKind } from "./types";
  import Brain from "@lucide/svelte/icons/brain";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { recapTargetAttributes } from "@reintersect/recap-svelte";
  import DebriefNoteMeta from "./DebriefNoteMeta.svelte";
  import { DEBRIEF_NOTE } from "./debriefNote";

  interface Props {
    line: DebriefLine;
    circle: string;
    cite: RecapCiteContext;
    onopen: (kind: DebriefOpenKind) => void;
  }

  const { line, circle, cite, onopen }: Props = $props();
</script>

<aside
  {...recapTargetAttributes(line.target)}
  aria-label={m.common_labels_from_memory()}
  class={DEBRIEF_NOTE}
>
  <p class="text-xs leading-5 text-muted-foreground [text-wrap:pretty]">
    <!-- biome-ignore format: the glyph and the privacy line must stay adjacent -->
    <Lock class="mr-1.5 inline-block size-3 align-[-1px]" aria-hidden="true" />{m.calls_recap_debrief_privacy({ circle })}
  </p>
  <p data-recap-text class="text-sm leading-6 text-foreground/85 [text-wrap:pretty]">
    <!-- biome-ignore format: the glyph and the sentence must stay adjacent -->
    <Brain class="mr-1.5 inline-block size-3.5 align-[-2px] text-muted-foreground" aria-hidden="true" />{line.text}
  </p>
  <DebriefNoteMeta cites={line.cites} {cite} {onopen} />
</aside>
