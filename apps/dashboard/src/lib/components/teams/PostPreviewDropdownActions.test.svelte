<script lang="ts">
  import type { CirclePost } from "./types";
  import { DropdownContextMenu } from "@reintersect/ui";
  import PostPreviewDropdownActions from "./PostPreviewDropdownActions.svelte";

  interface Props {
    post: CirclePost;
  }

  const { post }: Props = $props();
</script>

<DropdownContextMenu.Root dropdownOpen={true}>
  <DropdownContextMenu.Area>
    <span>Conversation</span>
  </DropdownContextMenu.Area>
  <PostPreviewDropdownActions
    currentActivityId={null}
    {post}
    teamSlug="design"
    onDelete={() => {}}
    onUpdateDecision={() => {}}
    onEdit={() => {}}
    onExecute={() => {}}
  />
</DropdownContextMenu.Root>
