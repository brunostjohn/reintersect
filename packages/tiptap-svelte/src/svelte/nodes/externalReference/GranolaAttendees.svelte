<script module lang="ts">
  const AVATAR_LIMIT = 4;
</script>

<script lang="ts">
  import type { GranolaAttendeePerson } from "./granolaAttendees";
  import { Array, Option } from "effect";
  import GranolaAvatarStack from "./GranolaAvatarStack.svelte";
  import { useGranolaMembers } from "./granolaMembers.svelte";

  interface Props {
    people: readonly GranolaAttendeePerson[];
  }

  const { people }: Props = $props();

  const directory = useGranolaMembers(() =>
    Array.filterMap(people, ({ email }) => Option.fromNullable(email)),
  );
  const names = $derived(people.map(({ label }) => label).join(", "));
</script>

{#if people.length > 0}
  <span class="inline-flex min-w-0 max-w-full items-center gap-2">
    <GranolaAvatarStack {people} {directory} max={AVATAR_LIMIT} size="size-5" />
    <span class="min-w-0 truncate" title={names}>{names}</span>
  </span>
{/if}
