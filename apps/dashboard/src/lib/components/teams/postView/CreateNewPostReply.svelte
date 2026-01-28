<script lang="ts">
  import type { QueryResultType } from "@rocicorp/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { useZero } from "$lib/components/zero";
  import { createId } from "@paralleldrive/cuid2";
  import { Tiptap } from "@reintersect/ui/tiptap";

  import CreateNewPostReplyActions from "./CreateNewPostReplyActions.svelte";
  import type { JSONContent } from "@tiptap/core";
  import { mutators } from "@reintersect/backend/zeroSchema";
  import { useDebounce } from "runed";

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
    previousIsEmpty = isEmpty;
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
</script>

<div
  class="flex flex-col gap-2 rounded-lg border bg-muted/50 p-4"
  class:sticky={shouldStick}
  class:backdrop-blur-lg={shouldStick}
  class:backdrop-brightness-50={shouldStick}
  class:backdrop-saturate-200={shouldStick}
  class:bottom-8={shouldStick}
>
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
    {isFocused}
    readyToSend={!isEmpty}
    class="ml-auto"
  />
</div>
