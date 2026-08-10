<script lang="ts">
  import { Tooltip } from "@reintersect/ui";
  import DesktopRecentPostsMenuContent from "$lib/components/DesktopRecentPostsMenuContent.svelte";

  interface Props {
    workspaceMemberId: string;
  }

  const { workspaceMemberId }: Props = $props();
</script>

<Tooltip.Provider>
  <DesktopRecentPostsMenuContent {workspaceMemberId} />
</Tooltip.Provider>
