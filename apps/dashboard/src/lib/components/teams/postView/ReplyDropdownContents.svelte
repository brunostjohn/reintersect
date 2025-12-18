<script lang="ts">
  import type { QueryResultType } from "@rocicorp/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { ReplyIcon } from "@reintersect/ui/icons";

  interface Props {
    reply:
      | NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number]
      | NonNullable<
          NonNullable<
            QueryResultType<typeof queries.posts.thisPost>
          >["comments"][number]["replies"][number]
        >;
    isSubReply?: boolean;
    onReplySelect?: () => void;
  }

  const { reply: maybeReply, isSubReply = false, onReplySelect = () => {} }: Props = $props();

  const reply = $derived(
    maybeReply as NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number]
  );
  const subreply = $derived(
    maybeReply as NonNullable<
      NonNullable<
        QueryResultType<typeof queries.posts.thisPost>
      >["comments"][number]["replies"][number]
    >
  );
</script>

<DropdownContextMenu.Content
  onCloseAutoFocus={(e) => e.preventDefault()}
  class="bg-opacity-30 backdrop-blur-lg backdrop-brightness-50 backdrop-saturate-150"
>
  <DropdownContextMenu.Item onSelect={onReplySelect} closeOnSelect onlyContextMenu={!isSubReply}>
    <ReplyIcon class="mr-2 size-4" />
    Reply{isSubReply ? " to this thread" : ""}
  </DropdownContextMenu.Item>
  <DropdownContextMenu.Item closeOnSelect onSelect={() => console.log("select")}
    >Item 2</DropdownContextMenu.Item
  >
  <DropdownContextMenu.Item>Item 3</DropdownContextMenu.Item>
</DropdownContextMenu.Content>
