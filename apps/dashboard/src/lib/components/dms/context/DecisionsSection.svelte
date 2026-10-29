<script lang="ts">
  import type { ContextDecision } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { relativeAge } from "@reintersect/ui";
  import { PHASE_TONES } from "@reintersect/ui/phaseGlyph";
  import { KindGlyph } from "$lib/components/circleChat/primitives";
  import ContextRow from "./ContextRow.svelte";
  import ContextSection from "./ContextSection.svelte";

  const DECISIONS_LIMIT = 5;

  interface Props {
    decisions: ReadonlyArray<ContextDecision>;
    nowMs: number;
  }

  const { decisions, nowMs }: Props = $props();
</script>

<ContextSection
  name="decisions"
  label={m.dm_context_section_decisions()}
  items={decisions}
  key={({ id }) => id}
  limit={DECISIONS_LIMIT}
>
  {#snippet row(item)}
    <ContextRow href={item.href} title={item.title}>
      {#snippet leading()}
        <KindGlyph kind="decision" class={PHASE_TONES.decided} />
      {/snippet}

      {#snippet line()}
        <span aria-hidden="true">{item.circle.emoji}</span>
        {item.circle.name}
      {/snippet}

      {#snippet trailing()}
        {relativeAge(item.decidedAt, nowMs, "narrow")}
      {/snippet}
    </ContextRow>
  {/snippet}
</ContextSection>
