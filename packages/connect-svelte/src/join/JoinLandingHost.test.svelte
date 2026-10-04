<script lang="ts">
  import type { JoinInvite } from "./types";
  import JoinActions from "./JoinActions.svelte";
  import JoinPage from "./JoinPage.svelte";

  interface Props {
    invite: JoinInvite | undefined;
    loadFailed?: boolean;
    notice?: string | undefined;
    slackPending?: boolean;
    reintersectHref: string;
    onaddtoslack: () => void;
    onretry: () => void;
  }

  const {
    invite,
    loadFailed = false,
    notice,
    slackPending = false,
    reintersectHref,
    onaddtoslack,
    onretry,
  }: Props = $props();
</script>

<JoinPage {invite} {loadFailed} {notice} {onretry}>
  {#snippet actions(loaded)}
    <JoinActions paths={loaded.paths} {reintersectHref} {slackPending} {onaddtoslack} />
  {/snippet}
</JoinPage>
