<script lang="ts">
  import { Separator, Tooltip, Button, Tiptap, useSuggestionState } from "@reintersect/ui";
  import type { JSONContent } from "@tiptap/core";
  import { createCommentMutation } from "./commentMutation";
  import { SendHorizonal } from "@reintersect/ui/icons";
  import { UserAvatar } from "../ui";
  import { useQueryClient } from "@tanstack/svelte-query";

  interface Props {
    teamSlug: string;
    postId: string;
  }

  const { teamSlug, postId }: Props = $props();

  let editorRef: ReturnType<typeof Tiptap> = $state(null)!;
  const queryClient = useQueryClient();
  const messageBoardPostCommentMutation = createCommentMutation(
    queryClient,
    () => ({
      teamSlug,
      postId,
    }),
    () => editorRef?.clearContent()
  );

  const editorId = $derived(editorRef?.getEditorId());

  let content = $state<JSONContent | null>(null);

  const canSubmit = $derived(
    content !== null && "content" in (content?.content?.[0] ?? {}) && !editorRef?.isEmpty()
  );

  const suggestionState = useSuggestionState();

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.metaKey) {
      e.preventDefault();

      if (!canSubmit || suggestionState.checkOpenByPrefix(editorId)) return;
      $messageBoardPostCommentMutation.mutateAsync({ content });
    }
  };

  const handleContentChange = (newContent: JSONContent) => {
    content = newContent;
  };
</script>

<div class="mb-2 flex flex-col gap-4 px-1">
  <Separator class="mx-auto mb-2 mt-4 max-w-[90%]" />
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="mx-4 mb-2 flex items-center justify-center gap-2" onkeydown={handleKeyDown}>
    <UserAvatar class="mb-auto" />
    <Tiptap
      placeholder="Start writing your reply or type '/' for commands..."
      shiftEnterIsNewLine
      ignoreEnter
      onContentChange={handleContentChange}
      disableDragHandle
      bind:this={editorRef}
      type="comments"
    />
    <Tooltip.Root delayDuration={500}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            size="icon"
            onclick={() => {
              if (!canSubmit) return;
              $messageBoardPostCommentMutation.mutateAsync({ content });
            }}
            disabled={!canSubmit}
            class="bg-brand-600 hover:bg-brand-500 mb-auto aspect-square size-8 w-fit rounded-full text-white transition-all disabled:opacity-50"
          >
            <SendHorizonal />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>Send</Tooltip.Content>
    </Tooltip.Root>
  </div>
  <!-- <Separator class="mx-auto max-w-[90%]" /> -->
</div>
