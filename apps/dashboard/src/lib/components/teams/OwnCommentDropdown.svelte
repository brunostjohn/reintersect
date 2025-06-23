<script lang="ts">
  import type { InferOutput } from "$lib/backendClient";
  import { Button, Dropdown, mergeProps, Tooltip } from "@reintersect/ui";
  import { Ellipsis, EllipsisVertical } from "@reintersect/ui/icons";
  import DeleteCommentModal from "./DeleteCommentModal.svelte";

  interface Props {
    comment: InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["infiniteComments"]["get"]["comments"][number] & {
      isPending: boolean;
    };
    teamSlug: string;
    postId: string;
  }

  const { comment, teamSlug, postId }: Props = $props();

  let open = $state(false);
</script>

<Dropdown.Root bind:open>
  <Dropdown.Trigger>
    {#snippet child({ props: dropdownProps })}
      <Tooltip.Root delayDuration={500}>
        <Tooltip.Trigger>
          {#snippet child({ props: tooltipProps })}
            <Button
              {...mergeProps(tooltipProps, dropdownProps)}
              variant="ghost"
              size="icon"
              class="h-6 w-6 rounded-full"
              disabled={comment.isPending}
            >
              <Ellipsis />
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content>
          <span>Options</span>
        </Tooltip.Content>
      </Tooltip.Root>
    {/snippet}
  </Dropdown.Trigger>
  <Dropdown.Content>
    <DeleteCommentModal
      commentId={comment.id}
      {teamSlug}
      {postId}
      onSuccess={() => {
        open = false;
      }}
    />
  </Dropdown.Content>
</Dropdown.Root>
