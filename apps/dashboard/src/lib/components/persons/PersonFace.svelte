<script lang="ts">
  import type { PersonFaceSource } from "./types";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { cn } from "@reintersect/ui";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";

  interface Props {
    person: PersonFaceSource;
    sizes: string;
    number?: number;
    class?: string;
  }

  const { person, sizes, number, class: className }: Props = $props();
</script>

{#if person.name !== null && person.memberId !== null}
  <RowAvatar
    memberId={person.memberId}
    user={person.user ?? { name: person.name }}
    {sizes}
    class={className}
  />
{:else if person.name !== null && person.personId !== null}
  <ExternalPersonAvatar id={person.personId} name={person.name} {sizes} class={className} />
{:else}
  <span
    class={cn(
      "grid place-items-center rounded-full bg-muted text-[10px] leading-none font-semibold text-muted-foreground tabular-nums",
      className,
    )}
  >
    {number}
  </span>
{/if}
