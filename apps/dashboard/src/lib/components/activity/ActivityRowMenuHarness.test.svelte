<script lang="ts">
  import type { ActivityEntry, ActivityRowActions } from "./types";
  import ActivityRowMenu from "./ActivityRowMenu.svelte";

  interface Props {
    entry: ActivityEntry;
    actions: ActivityRowActions;
    onselect: () => void;
  }

  const { entry, actions, onselect }: Props = $props();
</script>

<ActivityRowMenu {entry} {...actions}>
  {#snippet row(menuProps)}
    <button {...menuProps} type="button" data-activity-row={entry.id} onclick={onselect}>
      {entry.title}
    </button>
  {/snippet}
</ActivityRowMenu>
