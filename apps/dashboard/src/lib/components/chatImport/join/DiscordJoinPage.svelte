<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { useTitle } from "$lib/hooks";
  import DiscordJoinScreen from "./DiscordJoinScreen.svelte";
  import { DiscordJoinState } from "./discordJoin.svelte";

  const join = new DiscordJoinState();

  useTitle((titleStore) => {
    titleStore.title = m.chat_import_join_page_title();
  });
</script>

<DiscordJoinScreen
  view={join.view}
  signingOut={join.signingOut}
  onContinue={join.continueWithDiscord}
  onJoin={join.join}
  onEnterWorkspace={join.enterWorkspace}
  onClaimThenEnter={join.claimThenEnter}
  onRetry={join.retry}
  onUseDifferentAccount={join.switchAccount}
/>
