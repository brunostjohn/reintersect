<script lang="ts">
  import type { ReferenceBlockBodyProps } from "#svelte/nodes/externalReference/providers/types.ts";
  import GranolaAttendees from "#svelte/nodes/externalReference/GranolaAttendees.svelte";
  import GranolaNoteExcerpt from "#svelte/nodes/externalReference/GranolaNoteExcerpt.svelte";
  import { granolaAttendeePeople } from "#svelte/nodes/externalReference/granolaAttendees.ts";
  import { linearDescriptionDocument } from "#svelte/nodes/externalReference/linearDescription.ts";
  import {
    referenceDateLabel,
    referenceDurationLabel,
  } from "#svelte/nodes/externalReference/referenceFormats.ts";

  const { details, excerpt }: ReferenceBlockBodyProps = $props();

  const note = $derived(details.provider === "granola" ? details : undefined);
  const quoted = $derived((excerpt?.text.trim().length ?? 0) > 0);
  const opening = $derived(
    !quoted && note?.description?.trim() ? linearDescriptionDocument(note.description) : null,
  );
  const people = $derived(granolaAttendeePeople(note?.attendees));
  const when = $derived(
    [referenceDateLabel(note?.startedAt), referenceDurationLabel(note?.durationMinutes)]
      .filter(Boolean)
      .join(" · "),
  );
</script>

{#if note}
  <div class="flex min-w-0 flex-col gap-2" data-granola-body>
    {#if opening}
      <GranolaNoteExcerpt
        content={opening}
        class="text-[13px] leading-[1.5] text-muted-foreground"
      />
    {/if}
    {#if people.length > 0}
      <div class="text-[13px] leading-[1.4] text-muted-foreground">
        <GranolaAttendees {people} />
      </div>
    {/if}
    {#if when}
      <p class="text-[13px] leading-[1.4] text-muted-foreground tabular-nums">{when}</p>
    {/if}
  </div>
{/if}
