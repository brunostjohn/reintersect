<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CopyTextMenuItem from "./CopyTextMenuItem.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Conversations/Copy text",
    component: CopyTextMenuItem,
    parameters: { layout: "centered" },
  });

  const CONTENT = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Follow up with ", marks: [{ type: "bold" }] },
          { type: "mention", attrs: { id: "member-ada", text: "Ada", itemType: "person" } },
        ],
      },
    ],
  };
</script>

<script lang="ts">
  import { DropdownContextMenu } from "@reintersect/ui";
</script>

{#snippet menu(content: typeof CONTENT, source: "post" | "reply")}
  <DropdownContextMenu.Root dropdownOpen>
    <DropdownContextMenu.Area><span>Conversation</span></DropdownContextMenu.Area>
    <DropdownContextMenu.Content>
      <CopyTextMenuItem {content} {source} />
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
{/snippet}

<Story name="Post with formatting and a mention">{@render menu(CONTENT, "post")}</Story>
<Story name="Reply with formatting and a mention">{@render menu(CONTENT, "reply")}</Story>
<Story name="Empty body">{@render menu({ type: "doc", content: [] }, "post")}</Story>
