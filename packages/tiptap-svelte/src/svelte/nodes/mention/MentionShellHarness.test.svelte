<script lang="ts">
  import type { MentionStatus } from "./mentionStatus";
  import MentionShell from "./MentionShell.svelte";

  let status = $state<MentionStatus>("loading");
  let activationCount = $state(0);

  export const makeActionable = () => {
    status = "available";
  };

  export const getActivationCount = () => activationCount;
</script>

<MentionShell
  id="post-1"
  label="Post title"
  serializedType="post"
  typeLabel="Post"
  {status}
  unavailableTitle="This post isn't available"
  href="#mention-target"
  onActivate={() => (activationCount += 1)}
>
  {#snippet chip()}
    Post title
  {/snippet}
  {#snippet details()}
    Post details
  {/snippet}
</MentionShell>
