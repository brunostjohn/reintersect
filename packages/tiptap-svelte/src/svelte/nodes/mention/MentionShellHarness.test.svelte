<script lang="ts">
  import type { MentionStatus } from "./mentionStatus";
  import MentionShell from "./MentionShell.svelte";

  let status = $state<MentionStatus>("loading");
  let activationCount = $state(0);
  let detailsActive = $state(false);

  export const makeActionable = () => {
    status = "available";
  };

  export const getActivationCount = () => activationCount;
  export const getDetailsActive = () => detailsActive;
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
  onDetailsActiveChange={(active) => (detailsActive = active)}
>
  {#snippet chip()}
    Post title
  {/snippet}
  {#snippet details()}
    Post details
  {/snippet}
</MentionShell>
