<script lang="ts">
  import type { MentionStatus } from "./mentionStatus";
  import MentionShell from "./MentionShell.svelte";

  let status = $state<MentionStatus>("loading");

  export const makeActionable = () => {
    status = "available";
  };
</script>

<MentionShell
  id="post-1"
  label="Post title"
  serializedType="post"
  typeLabel="Post"
  {status}
  unavailableTitle="This post isn't available"
  onActivate={() => undefined}
>
  {#snippet chip()}
    Post title
  {/snippet}
  {#snippet details()}
    Post details
  {/snippet}
</MentionShell>
