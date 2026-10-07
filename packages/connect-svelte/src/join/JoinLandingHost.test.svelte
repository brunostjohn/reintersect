<script lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
  import type { JoinInvite } from "./types";
  import JoinActions from "./JoinActions.svelte";
  import JoinPage from "./JoinPage.svelte";

  interface Props {
    invite: JoinInvite | undefined;
    loadFailed?: boolean;
    notice?: string | undefined;
    pending?: ConnectChatProvider | null;
    reintersectHref: string;
    onadd: (provider: ConnectChatProvider) => void;
    onretry: () => void;
  }

  const {
    invite,
    loadFailed = false,
    notice,
    pending = null,
    reintersectHref,
    onadd,
    onretry,
  }: Props = $props();
</script>

<JoinPage {invite} {loadFailed} {notice} {onretry}>
  {#snippet actions(loaded)}
    <JoinActions paths={loaded.paths} {reintersectHref} {pending} {onadd} />
  {/snippet}
</JoinPage>
