<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { Editor, type JSONContent } from "@tiptap/core";
  import StarterKit from "@tiptap/starter-kit";
  import Placeholder from "@tiptap/extension-placeholder";
  import BubbleMenuExt from "@tiptap/extension-bubble-menu";
  import Typography from "@tiptap/extension-typography";
  import { cn } from "@reintersect/ui";
  import Underline from "@tiptap/extension-underline";
  import GlobalDragHandle from "tiptap-extension-global-drag-handle";
  import { writable } from "svelte/store";
  import { SlashCommandExtension } from "./slashMenu";
  import BubbleMenu from "./BubbleMenu.svelte";
  import { ignoreCmdEnter as IgnoreCmdEnterExtension } from "./ignoreCmdEnter";

  interface Props {
    class?: string;
    className?: string;
    autofocus?: boolean;
    editable?: boolean;
    placeholder?: string;
    smallerHeadings?: boolean;
    json?: JSONContent | null;
    onFocusChange?: (focus: boolean) => void;
    disableDragHandle?: boolean;
    ignoreCmdEnter?: boolean;
  }

  let {
    class: className,
    autofocus = false,
    editable = true,
    smallerHeadings = true,
    disableDragHandle = false,
    placeholder = "Press '/' for commands...",
    json = $bindable<JSONContent | null>(null),
    onFocusChange = () => {},
    ignoreCmdEnter = false,
  }: Props = $props();

  let editor: Editor | null = $state(null);
  let editorContainer: HTMLDivElement | null = $state(null);
  let bubbleMenuContainer: HTMLDivElement | null = $state(null);

  export const focusEditor = () => {
    editor?.commands.focus();
  };

  let updatedByEffect = $state(false);

  const jsonStore = writable<{
    jsonContent: JSONContent | null;
    updatedByEditor: boolean;
  }>({
    jsonContent: null,
    updatedByEditor: false,
  });

  const timeout: ReturnType<typeof setTimeout> | null = null;

  onMount(() => {
    if (!editorContainer) return;

    editor = new Editor({
      element: editorContainer,
      extensions: [
        StarterKit.configure({
          heading: {
            levels: [1, 2, 3],
            HTMLAttributes: {
              class: "tiptap-heading",
            },
          },
        }),
        Placeholder.configure({
          placeholder: () => placeholder,
        }),
        BubbleMenuExt.configure({
          element: bubbleMenuContainer,
        }),
        Typography.configure({}),
        Underline.configure({}),
        SlashCommandExtension.configure({}),
        ...(editable && !disableDragHandle
          ? [
              GlobalDragHandle.configure({
                dragHandleWidth: 20,
              }),
            ]
          : []),
        ...(ignoreCmdEnter ? [IgnoreCmdEnterExtension] : []),
      ],
      autofocus,
      editable,
      onTransaction: () => {
        editor = editor;
      },
      onUpdate: ({ editor }) => {
        jsonStore.set({
          jsonContent: editor?.getJSON() ?? null,
          updatedByEditor: true,
        });
        updatedByEffect = false;
      },
      onFocus: () => {
        onFocusChange(true);
      },
      onBlur: () => {
        onFocusChange(false);
      },
    });

    if (json) {
      editor?.commands.setContent(json);
    }

    const unsubscribe = jsonStore.subscribe((newJson) => {
      if (newJson.updatedByEditor) {
        json = newJson.jsonContent;
      }

      if (!newJson.updatedByEditor) {
        editor?.commands.setContent(newJson.jsonContent);
      }
    });

    return () => {
      unsubscribe();
      editor?.destroy();
    };
  });

  $effect(() => {
    if (!json) return;
    untrack(() => jsonStore.set({ jsonContent: json, updatedByEditor: false }));
  });
</script>

<div class="w-full {className}">
  <div bind:this={bubbleMenuContainer}>
    <BubbleMenu {editor} />
  </div>

  <div
    bind:this={editorContainer}
    class={cn("w-full border-none focus:ring-0", className, {
      "pl-4": editable && !disableDragHandle,
    })}
    class:smallerHeadings
  ></div>
</div>

<style>
  :global(.ProseMirror-focused) {
    outline: none;
  }

  :global(.tiptap p.is-empty::before) {
    content: attr(data-placeholder);
    float: left;
    height: 0;
    pointer-events: none;
    @apply text-muted-foreground;
  }

  :global(.tiptap-heading) {
    /* @apply text-muted-foreground; */
  }

  .smallerHeadings :global(h1.tiptap-heading) {
    @apply text-2xl font-semibold;
  }

  .smallerHeadings :global(h2.tiptap-heading) {
    @apply text-xl font-semibold;
  }

  .smallerHeadings :global(h3.tiptap-heading) {
    @apply text-lg font-semibold;
  }

  :global(h1.tiptap-heading) {
    @apply text-3xl font-semibold;
  }

  :global(h2.tiptap-heading) {
    @apply text-2xl font-semibold;
  }

  :global(h3.tiptap-heading) {
    @apply text-xl font-semibold;
  }

  :global(.drag-handle) {
    position: fixed;
    opacity: 1;
    transition: opacity ease-in 0.2s;
    border-radius: 0.25rem;

    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10' style='fill: rgba(0, 0, 0, 0.5)'%3E%3Cpath d='M3,2 C2.44771525,2 2,1.55228475 2,1 C2,0.44771525 2.44771525,0 3,0 C3.55228475,0 4,0.44771525 4,1 C4,1.55228475 3.55228475,2 3,2 Z M3,6 C2.44771525,6 2,5.55228475 2,5 C2,4.44771525 2.44771525,4 3,4 C3.55228475,4 4,4.44771525 4,5 C4,5.55228475 3.55228475,6 3,6 Z M3,10 C2.44771525,10 2,9.55228475 2,9 C2,8.44771525 2.44771525,8 3,8 C3.55228475,8 4,8.44771525 4,9 C4,9.55228475 3.55228475,10 3,10 Z M7,2 C6.44771525,2 6,1.55228475 6,1 C6,0.44771525 6.44771525,0 7,0 C7.55228475,0 8,0.44771525 8,1 C8,1.55228475 7.55228475,2 7,2 Z M7,6 C6.44771525,6 6,5.55228475 6,5 C6,4.44771525 6.44771525,4 7,4 C7.55228475,4 8,4.44771525 8,5 C8,5.55228475 7.55228475,6 7,6 Z M7,10 C6.44771525,10 6,9.55228475 6,9 C6,8.44771525 6.44771525,8 7,8 C7.55228475,8 8,8.44771525 8,9 C8,9.55228475 7.55228475,10 7,10 Z'%3E%3C/path%3E%3C/svg%3E");
    background-size: calc(0.5em + 0.375rem) calc(0.5em + 0.375rem);
    background-repeat: no-repeat;
    background-position: center;
    width: 1.2rem;
    height: 1.5rem;
    z-index: 50;
    cursor: grab;

    &:hover {
      background-color: var(--novel-stone-100);
      transition: background-color 0.2s;
    }

    &:active {
      background-color: var(--novel-stone-200);
      transition: background-color 0.2s;
      cursor: grabbing;
    }

    &.hide {
      opacity: 0;
      pointer-events: none;
    }

    @media screen and (max-width: 600px) {
      display: none;
      pointer-events: none;
    }
  }

  :global(.dark .drag-handle) {
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10' style='fill: rgba(255, 255, 255, 0.5)'%3E%3Cpath d='M3,2 C2.44771525,2 2,1.55228475 2,1 C2,0.44771525 2.44771525,0 3,0 C3.55228475,0 4,0.44771525 4,1 C4,1.55228475 3.55228475,2 3,2 Z M3,6 C2.44771525,6 2,5.55228475 2,5 C2,4.44771525 2.44771525,4 3,4 C3.55228475,4 4,4.44771525 4,5 C4,5.55228475 3.55228475,6 3,6 Z M3,10 C2.44771525,10 2,9.55228475 2,9 C2,8.44771525 2.44771525,8 3,8 C3.55228475,8 4,8.44771525 4,9 C4,9.55228475 3.55228475,10 3,10 Z M7,2 C6.44771525,2 6,1.55228475 6,1 C6,0.44771525 6.44771525,0 7,0 C7.55228475,0 8,0.44771525 8,1 C8,1.55228475 7.55228475,2 7,2 Z M7,6 C6.44771525,6 6,5.55228475 6,5 C6,4.44771525 6.44771525,4 7,4 C7.55228475,4 8,4.44771525 8,5 C8,5.55228475 7.55228475,6 7,6 Z M7,10 C6.44771525,10 6,9.55228475 6,9 C6,8.44771525 6.44771525,8 7,8 C7.55228475,8 8,8.44771525 8,9 C8,9.55228475 7.55228475,10 7,10 Z'%3E%3C/path%3E%3C/svg%3E");
  }
</style>
