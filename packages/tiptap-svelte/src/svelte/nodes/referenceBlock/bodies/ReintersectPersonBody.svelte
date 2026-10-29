<script lang="ts">
  import type { ReintersectPersonData } from "#svelte/nodes/externalReference/types.ts";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import { REFERENCE_BODY_LINE_CLASS } from "#svelte/nodes/externalReference/visual.ts";

  interface Props {
    person: ReintersectPersonData;
  }

  const { person }: Props = $props();

  const subtitle = $derived(person.subtitle?.trim() ?? "");
</script>

<div class="flex min-w-0 items-center gap-2.5" data-reintersect-person={person.id}>
  <FacehashAvatar
    id={person.id}
    name={person.name}
    imageUrl={person.imageUrl}
    srcset={person.imageSrcset}
    sizes="24px"
    class="size-6 shrink-0 rounded-full text-[10px]"
  />
  {#if subtitle}
    <p class="min-w-0 flex-1 truncate {REFERENCE_BODY_LINE_CLASS}">{subtitle}</p>
  {/if}
</div>
