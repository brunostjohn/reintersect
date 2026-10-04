<script lang="ts">
  import type { ViewerCallRsvpGroup } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { Array } from "effect";
  import ViewerCallFaces from "./ViewerCallFaces.svelte";

  interface Props {
    groups: ReadonlyArray<ViewerCallRsvpGroup>;
  }

  const { groups }: Props = $props();
</script>

<ul
  class="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5"
  aria-label={m.calls_recap_rsvp_whos_coming()}
>
  {#each groups as group (group.key)}
    {@const names = Array.join(
      Array.map(group.people, (person) => (person.kind === "actor" ? person.actor.name : person.name)),
      ", ",
    )}
    <li class="flex items-center gap-1.5" title={names}>
      <ViewerCallFaces people={group.people} size="sm" dimmed={group.key === "declined"} />
      <span
        class={cn(
          "whitespace-nowrap text-xs tabular-nums",
          group.key === "going" ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {group.label}
        {group.people.length}
      </span>
      <span class="sr-only">: {names}</span>
    </li>
  {/each}
</ul>
