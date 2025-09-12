<script lang="ts">
  import { Button, Dropdown, mergeProps, Tooltip } from "@reintersect/ui";
  import { Ellipsis } from "@reintersect/ui/icons";
  import DeleteCommentModal from "./DeleteCommentModal.svelte";
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";

  interface Props {
    comment: ThisPostResult["comments"][number];
  }

  const { comment }: Props = $props();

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
              disabled={false}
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
      onSuccess={() => {
        open = false;
      }}
    />
  </Dropdown.Content>
</Dropdown.Root>
