<script module lang="ts">
  const RING_CLASS = "rounded-full ring-2 ring-primary-foreground";
</script>

<script lang="ts">
  import type { GranolaAttendeePerson } from "./granolaAttendees";
  import type { GranolaMemberDirectory } from "./granolaMembers.svelte";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    people: readonly GranolaAttendeePerson[];
    directory: GranolaMemberDirectory;
    max: number;
    size: string;
  }

  const { people, directory, max, size }: Props = $props();

  const shown = $derived(people.slice(0, max));
  const overflow = $derived(Math.max(people.length - max, 0));
</script>

<span class="flex shrink-0 items-center -space-x-1.5">
  {#each shown as person (person.key)}
    {@const member = directory.member(person.email)}
    <FacehashAvatar
      id={member?.id ?? person.key}
      name={member?.name || person.label}
      imageUrl={member?.imageUrl}
      class={cn("shrink-0", size, RING_CLASS)}
    />
  {/each}
  {#if overflow > 0}
    <span
      class={cn(
        "grid shrink-0 place-items-center bg-muted font-medium leading-none text-muted-foreground tabular-nums",
        size,
        RING_CLASS,
      )}
      >+{overflow}</span
    >
  {/if}
</span>
