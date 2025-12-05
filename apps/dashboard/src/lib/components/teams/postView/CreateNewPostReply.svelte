<script lang="ts">
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { useZero } from "$lib/components/zero";
  import { createId } from "@paralleldrive/cuid2";
  import { Tiptap } from "@reintersect/ui/tiptap";

  import CreateNewPostReplyActions from "./CreateNewPostReplyActions.svelte";
  import type { JSONContent } from "@tiptap/core";

  interface Props {
    post: NonNullable<ThisPostResult>;
  }

  const { post }: Props = $props();

  let isFocused = $state(false);
  let editorRef: Tiptap | null = $state.raw(null);
  const z = useZero();

  const handleSend = () => {
    z.mutate.comment.create({
      content: editorRef?.getTrimmedContent() as JSONContent,
      postId: post.id,
      id: createId(),
    });

    editorRef?.clearContent();
  };
</script>

<div class="bg-muted/50 flex flex-col gap-2 rounded-lg border p-4">
  <Tiptap
    type="comments"
    fuckYourPadding
    placeholder="Leave a reply..."
    onFocusChange={(focus) => {
      isFocused = focus;
    }}
    bind:this={editorRef}
  />
  <CreateNewPostReplyActions onSend={handleSend} {isFocused} class="ml-auto" />
</div>
