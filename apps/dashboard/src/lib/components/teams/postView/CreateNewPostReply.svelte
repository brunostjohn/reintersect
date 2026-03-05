<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import { queries } from "@reintersect/backend/zero";
  import { useZero } from "$lib/components/zero";
  import { createId } from "@paralleldrive/cuid2";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import CreateNewPostReplyActions from "./CreateNewPostReplyActions.svelte";
  import type { JSONContent } from "@tiptap/core";
  import { mutators } from "@reintersect/backend/zero";
  import { useDebounce } from "runed";
  import { invariant } from "$lib/utils";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
  }

  const { post }: Props = $props();

  let isFocused = $state(false);
  let isEmpty = $state(true);
  let previousIsEmpty = $state(true);
  const shouldStick = $derived(!isEmpty || (isEmpty && isFocused && !previousIsEmpty));

  let editorRef: Tiptap | null = $state.raw(null);
  const z = useZero();

  const updateReadyToSend = useDebounce(() => {
    const newIsEmpty = editorRef?.isContentEmpty() ?? true;
    isEmpty = newIsEmpty;
  }, 100);

  const handleSend = () => {
    if (editorRef?.isContentEmpty()) return;

    z.mutate(
      mutators.comment.create({
        content: editorRef?.getTrimmedContent() as JSONContent,
        postId: post.id,
        id: createId(),
      })
    );

    editorRef?.clearContent();
    editorRef?.blurEditor();
    isEmpty = true;
  };

  const attachFile = () => {
    const editor = editorRef?.get();
    invariant(editor, "editor not found");
    editor!.commands.attachFile();
  };
</script>

<!-- <div class="mx-auto max-w-screen-xl px-8 pb-4 pt-4"> -->
<div class="-mt-2 flex flex-col gap-2 rounded-lg border bg-muted/50 p-4">
  <Tiptap
    type="comments"
    fuckYourPadding
    placeholder="Leave a reply..."
    onFocusChange={(focus) => {
      isFocused = focus;
      previousIsEmpty = isEmpty;
    }}
    onContentChange={updateReadyToSend}
    bind:this={editorRef}
  />
  <CreateNewPostReplyActions
    onSend={handleSend}
    onAttachFile={attachFile}
    {isFocused}
    readyToSend={!isEmpty}
    class="ml-auto"
  />
</div>
<!-- </div> -->
