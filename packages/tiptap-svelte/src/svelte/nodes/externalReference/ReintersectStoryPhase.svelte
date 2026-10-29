<script lang="ts">
  import type { StoryPhase } from "@reintersect/effect/schema";
  import type { ReintersectStoryOutsidePerson } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    phase: StoryPhase;
    label: string;
    lead?: ReintersectStoryOutsidePerson;
    emphasized?: boolean;
    class?: string;
  }

  const { phase, label, lead, emphasized = false, class: className }: Props = $props();
</script>

<span
  class={cn(
    "inline-flex min-w-0 items-center gap-1.5",
    emphasized ? "text-foreground/80" : "text-muted-foreground",
    className,
  )}
  data-story-phase={phase}
>
  <PhaseGlyph {phase} />
  <span class="min-w-0 truncate">{label}</span>
  {#if lead}
    <span class="shrink-0 text-muted-foreground" data-story-phase-external="">
      {m.people_external_mark()}
    </span>
    {#if lead.probable}
      <span class="shrink-0 text-muted-foreground" data-story-phase-probable="">
        {m.people_probably_mark()}
      </span>
    {/if}
  {/if}
</span>
