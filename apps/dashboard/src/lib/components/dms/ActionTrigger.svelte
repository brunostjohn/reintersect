<script lang="ts">
  import type { Tiptap } from "@reintersect/ui/tiptap";
  import type { Editor } from "@tiptap/core";
  import type { Snippet } from "svelte";
  import { cn, Tooltip, toggleVariants } from "@reintersect/ui";

  interface Props {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    icon: any;
    children: Snippet;
    label?: string;
    key: string;
    option?: boolean;
    command?: boolean;
    shift?: boolean;
    editorRef: ReturnType<typeof Tiptap> | null;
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
          toggleVariants({ variant: "outline" }),
          "hover:bg-opacity-50 data-[state=on]:bg-opacity-50"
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
