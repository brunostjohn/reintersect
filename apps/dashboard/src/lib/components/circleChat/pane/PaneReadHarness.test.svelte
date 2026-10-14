<script lang="ts">
  import { setNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
  import ConversationSidePane from "./ConversationSidePane.svelte";

  interface Props {
    initialPostId?: string;
    keyed?: boolean;
  }

  const { initialPostId, keyed = true }: Props = $props();

  setNotificationReadContext();

  // svelte-ignore state_referenced_locally
  let postId = $state(initialPostId);

  const ignore = () => undefined;

  export const open = (nextPostId: string) => {
    postId = nextPostId;
  };
  export const close = () => {
    postId = undefined;
  };
</script>

{#snippet pane(openPostId: string)}
  <ConversationSidePane
    teamId="team-launch"
    teamSlug="launch"
    postId={openPostId}
    circleName="Launch"
    placement="side"
    onclose={ignore}
    onopen={ignore}
    onredirect={ignore}
    onjump={ignore}
  />
{/snippet}

{#if postId !== undefined && keyed}
  {#key postId}
    {@render pane(postId)}
  {/key}
{:else if postId !== undefined}
  {@render pane(postId)}
{/if}
