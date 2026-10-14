<script lang="ts">
  import type { FiledReply } from "./types";
  import { DropdownContextMenu } from "@reintersect/ui";
  import ReplyDropdownContents from "./ReplyDropdownContents.svelte";

  interface Props {
    reply: FiledReply;
    menu: "dropdown" | "contextMenu";
    isSubReply?: boolean;
    onEdit?: () => void;
    onReplySelect?: () => void;
  }

  const { reply, menu, isSubReply = false, onEdit = () => {}, onReplySelect }: Props = $props();
</script>

<DropdownContextMenu.Root
  dropdownOpen={menu === "dropdown"}
  contextMenuOpen={menu === "contextMenu"}
>
  <DropdownContextMenu.Area>
    <span>Reply</span>
  </DropdownContextMenu.Area>
  <ReplyDropdownContents
    {reply}
    {isSubReply}
    {onEdit}
    {onReplySelect}
    onDelete={() => {}}
    teamSlug="product"
  />
</DropdownContextMenu.Root>
