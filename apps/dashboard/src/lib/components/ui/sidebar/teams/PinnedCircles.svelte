<script lang="ts">
  import type { PinnedCircleDnd } from "./pinnedCircleDnd.svelte";
  import { teamMemberReadState } from "@reintersect/zero/helpers";
  import { createRowMotion } from "$lib/dnd/rowMotion.svelte";
  import TeamsCollapsible from "./TeamsCollapsible.svelte";

  interface Props {
    dnd: PinnedCircleDnd;
    counts: Readonly<Record<string, number>>;
  }

  const { dnd, counts }: Props = $props();

  const ROW_CLASS =
    "transition-opacity [&.drop-after]:after:content-none [&.drop-before]:before:content-none data-[drag-source]:opacity-40";

  const motion = createRowMotion(() => dnd.orderedRows.map(({ id }) => id));
</script>

{#each dnd.orderedRows as row (row.id)}
  {@const { membership, team } = row.signal}
  <TeamsCollapsible
    isOwner={membership.role === "owner"}
    {team}
    {...teamMemberReadState(membership)}
    notificationMode={membership.notificationMode}
    notificationsMutedAt={membership.notificationsMutedAt}
    notificationsMutedUntil={membership.notificationsMutedUntil}
    notificationCount={counts[team.id] ?? 0}
    pinned
    class={ROW_CLASS}
    data-pinned-circle=""
    data-drag-source={dnd.isDragSource(row.id) ? "" : undefined}
    {@attach dnd.source(() => row)}
    {@attach dnd.target(() => row)}
    {@attach motion.track(() => row.id)}
  />
{/each}
