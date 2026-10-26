<script lang="ts">
  import type { ActivityFilter } from "./types";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import Inbox from "@lucide/svelte/icons/inbox";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import ActivityPaneState from "./ActivityPaneState.svelte";

  interface Props {
    filter: ActivityFilter;
    onshowall: () => void;
  }

  const { filter, onshowall }: Props = $props();
</script>

{#if filter === "unread"}
  <ActivityPaneState icon={CircleCheck} tone="done" title={m.activity_unread_empty_title()}>
    {#snippet action()}
      <Button
        variant="outline"
        size="sm"
        class="h-8 rounded-md border-border/70 text-[13px]"
        onclick={onshowall}
      >
        {m.activity_show_all()}
      </Button>
    {/snippet}
  </ActivityPaneState>
{:else}
  <ActivityPaneState icon={Inbox} title={m.activity_empty_title()} body={m.activity_empty_body()} />
{/if}
