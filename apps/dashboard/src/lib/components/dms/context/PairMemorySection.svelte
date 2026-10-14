<script lang="ts">
  import type { ContextMemory } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { MachineText } from "$lib/components/circleChat/primitives";
  import ContextSection from "./ContextSection.svelte";

  const MEMORY_LIMIT = 5;

  interface Props {
    memories: ReadonlyArray<ContextMemory>;
    partnerName: string;
  }

  const { memories, partnerName }: Props = $props();

  const note = $derived(
    partnerName
      ? m.dm_context_memory_note({ name: partnerName })
      : m.dm_context_memory_note_unnamed(),
  );
</script>

<ContextSection
  name="memory"
  label={m.dm_context_section_memory()}
  items={memories}
  key={({ id }) => id}
  limit={MEMORY_LIMIT}
  {note}
>
  {#snippet row(item)}
    <MachineText wrap announce={false} class="py-1 text-[13px] leading-5">{item.text}</MachineText>
  {/snippet}
</ContextSection>
