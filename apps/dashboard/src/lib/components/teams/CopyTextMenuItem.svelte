<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import Copy from "@lucide/svelte/icons/copy";
  import { m } from "@reintersect/copy/messages";
  import { contentToClipboardPayload, writeClipboardPayload } from "@reintersect/tiptap-svelte";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { analytics } from "$lib/analytics";
  import { standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    content: JSONContent;
    source: "post" | "reply";
  }

  const { content, source }: Props = $props();

  const handleCopyError = standardErrorHandlerFactory(m.circles_copy_text_failed());
  const handleCopy = async () => {
    try {
      await writeClipboardPayload(
        contentToClipboardPayload(content, source === "post" ? "posts" : "comments"),
      );
      analytics.capture("conversation_text_copied", { source });
    } catch (error) {
      handleCopyError(error);
    }
  };
</script>

<DropdownContextMenu.Item closeOnSelect onSelect={handleCopy} disabled={!content.content?.length}>
  <Copy class="mr-2 size-4" />
  {m.circles_copy_text()}
</DropdownContextMenu.Item>
