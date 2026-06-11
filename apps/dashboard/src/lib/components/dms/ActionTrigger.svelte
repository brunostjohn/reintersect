<script lang="ts">
  import type { TiptapHandle } from "@reintersect/tiptap/svelte";
  import type { Editor } from "@tiptap/core";
  import type { Component, Snippet } from "svelte";
  import { cn, Tooltip } from "@reintersect/ui";

  interface Props {
    icon: Component<{ class?: string }>;
    children: Snippet;
    label?: string;
    key: string;
    option?: boolean;
    command?: boolean;
    shift?: boolean;
    editorRef: TiptapHandle | null;
    action?: (editor: Editor) => void;
  }

  const {
    icon: Icon,
    children,
    label,
    key,
    option = false,
    command = true,
    shift = false,
    action = () => {},
    editorRef,
  }: Props = $props();

  const commandKey = "⌘";
  const shiftKey = "⇧";
  const optionKey = "⌥";

  const modifier = $derived(
    (command ? commandKey : "") + (shift ? shiftKey : "") + (option ? optionKey : ""),
  );
  const modifierKey = $derived(modifier + key);
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <button
        type="button"
        {...props}
        aria-label={label}
        class={cn(
          "inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        )}
        onclick={() => {
          const editor = editorRef?.get();
          if (!editor) return;
          action(editor);
        }}
      >
        <Icon class="size-4" />
      </button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="flex flex-col justify-center gap-1 text-center">
    <p>{@render children()}</p>
    <span class="rounded-md bg-muted px-2 py-1 text-xs"> {modifierKey} </span>
  </Tooltip.Content>
</Tooltip.Root>
