<script lang="ts">
  import { SendHorizonal } from "@reintersect/ui/icons";
  import { Button, Tooltip } from "@reintersect/ui";
  import type { Tiptap } from "@reintersect/ui";

  interface Props {
    editorRef: ReturnType<typeof Tiptap> | null;
  }

  const { editorRef }: Props = $props();

  let canSubmit = $state(false);

  $effect(() => {
    const editor = editorRef?.get();
    if (!editor) return;

    const handleUpdateOrTransaction = () => {
      canSubmit = !editor.isEmpty;
    };

    editor.on("update", handleUpdateOrTransaction);
    editor.on("transaction", handleUpdateOrTransaction);

    return () => {
      editor.off("update", handleUpdateOrTransaction);
      editor.off("transaction", handleUpdateOrTransaction);
    };
  });
</script>

<Tooltip.Root delayDuration={700} disabled={!canSubmit}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        class="ml-auto h-8 w-8 rounded-full bg-[#9068f7aa] text-white transition-all hover:bg-[#9068f7ff]"
        disabled={!canSubmit}
      >
        <SendHorizonal />
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="flex flex-col justify-center gap-1 text-center">
    <p>Send message</p>
    <span class="rounded-md bg-muted px-2 py-1 text-xs"> ↵ </span>
  </Tooltip.Content>
</Tooltip.Root>
