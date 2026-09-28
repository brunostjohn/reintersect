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

<p>
  before
  <span data-node-view-wrapper="" style="white-space: normal;">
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
        <span data-anchor-skip>Post details</span>
      {/snippet}
    </MentionShell>
  </span>
  after
</p>
