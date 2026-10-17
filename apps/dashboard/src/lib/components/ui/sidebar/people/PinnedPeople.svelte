<script lang="ts">
  import type { NamedPeopleSignal } from "$lib/components/peopleAll/types";
  import type { PinnedRowDnd } from "$lib/dnd/pinnedRowDnd.svelte";
  import { memberPresence } from "@reintersect/zero/helpers";
  import { createRowMotion } from "$lib/dnd/rowMotion.svelte";
  import PersonItem from "./PersonItem.svelte";

  interface Props {
    dnd: PinnedRowDnd<NamedPeopleSignal>;
  }

  const { dnd }: Props = $props();

  const ROW_CLASS =
    "transition-opacity [&.drop-after]:after:content-none [&.drop-before]:before:content-none data-[drag-source]:opacity-40";

  const motion = createRowMotion(() => dnd.orderedRows.map(({ id }) => id));
</script>

{#each dnd.orderedRows as row (row.id)}
  {@const { person } = row.signal}
  <PersonItem
    id={person.id}
    user={person.user}
    conversation={person.fromConversations[0]}
    timeZone={person.timeZone}
    status={memberPresence(person)}
    pinned
    class={ROW_CLASS}
    data-pinned-person=""
    data-drag-source={dnd.isDragSource(row.id) ? "" : undefined}
    {@attach dnd.source(() => row)}
    {@attach dnd.target(() => row)}
    {@attach motion.track(() => row.id)}
  />
{/each}
