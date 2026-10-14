<script lang="ts">
  import type { ReactionGroup } from "$lib/components/reactions/reactionActors";
  import { Tooltip } from "@reintersect/ui";
  import ChatReactions from "./ChatReactions.svelte";

  interface Props {
    groups: ReadonlyArray<ReactionGroup>;
    live: boolean;
  }

  const { groups, live }: Props = $props();
</script>

<Tooltip.Provider>
  <ChatReactions {groups} {live} onReact={() => undefined} onUnreact={() => undefined} />
</Tooltip.Provider>
