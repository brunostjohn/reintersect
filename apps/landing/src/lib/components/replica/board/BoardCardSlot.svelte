<script lang="ts">
  import type { BoardCardDisplay } from "$lib/components/replica/types";
  import type { PersonId } from "$lib/story/types";
  import Grow from "$lib/components/replica/base/Grow.svelte";
  import { materialiseStyle } from "$lib/components/replica/base/motion";
  import BoardCard from "./BoardCard.svelte";

  interface Props {
    display: BoardCardDisplay;
    viewer: PersonId;
    gap: string;
  }

  const { display, viewer, gap }: Props = $props();
</script>

<li>
  <Grow progress={display.progress}>
    <div
      class={["origin-top", gap]}
      style={display.progress < 1 ? materialiseStyle(display.progress) : undefined}
    >
      <BoardCard {display} {viewer} />
    </div>
  </Grow>
</li>
