<script lang="ts">
  import type { CirclePost } from "./types";
  import { DropdownContextMenu } from "@reintersect/ui";
  import PostPreviewDropdownActions from "./PostPreviewDropdownActions.svelte";

  interface Props {
    post: CirclePost;
    onSharePublicly?: () => void;
  }

  const { post, onSharePublicly }: Props = $props();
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
    {onSharePublicly}
  />
</DropdownContextMenu.Root>
