<script lang="ts">
  import { onMount } from "svelte";
  import { Editor, type JSONContent } from "@tiptap/core";
  import StarterKit from "@tiptap/starter-kit";
  import Placeholder from "@tiptap/extension-placeholder";
  import BubbleMenuExt from "@tiptap/extension-bubble-menu";
  import Typography from "@tiptap/extension-typography";
  import { cn } from "@reintersect/ui";
  import Underline from "@tiptap/extension-underline";
  import GlobalDragHandle from "tiptap-extension-global-drag-handle";
  import { writable } from "svelte/store";
  import { all, createLowlight } from "lowlight";
  import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
  import { toast } from "svelte-sonner";
  import { SlashCommandExtension } from "./slashMenu";
  import BubbleMenu from "./BubbleMenu.svelte";
  import { ignoreCmdEnter as IgnoreCmdEnterExtension } from "./ignoreCmdEnter";
  import { ignoreEnter as IgnoreEnterExtension } from "./ignoreEnter";
  import { appendIf } from "./utils";
  import { shiftEnter } from "./shiftEnter";
  import Link from "./link";
  import LinkBubbleMenu from "./LinkBubbleMenu.svelte";
  import { Image } from "./image";
  import { FileHandler } from "./file";
  import { dev } from "$app/environment";
  import { fileToBase64 } from "./image/utils";

  interface Props {
    class?: string;
    className?: string;
    autofocus?: boolean;
    editable?: boolean;
    placeholder?: string;
    smallerHeadings?: boolean;
    json?: JSONContent | null;
    onFocusChange?: (focus: boolean) => void;
    onContentChange?: (content: JSONContent) => void;
    disableDragHandle?: boolean;
    ignoreCmdEnter?: boolean;
    ignoreEnter?: boolean;
    disableDefaultExtensions?: boolean;
    fuckYourPadding?: boolean;
    placeholderOnlyFirstLine?: boolean;
    shiftEnterIsNewLine?: boolean;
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
    onContentChange = () => {},
    ignoreCmdEnter = false,
    disableDefaultExtensions = false,
    fuckYourPadding = false,
    placeholderOnlyFirstLine = false,
    ignoreEnter = false,
    shiftEnterIsNewLine = false,
  }: Props = $props();

  let editor: Editor | null = $state(null);
  let editorContainer: HTMLDivElement | null = $state(null);
  let bubbleMenuContainer: HTMLDivElement | null = $state(null);

  export const focusEditor = () => {
    editor?.commands.focus();
  };
  export const getContent = () => editor?.getJSON();
  export const setContent = (content: JSONContent) => editor?.commands.setContent(content);
  export const clearContent = () => editor?.commands.setContent("");
  export const get = () => editor;
  export const isActive = (name: string) => editor?.isActive(name);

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

    const lowlight = createLowlight(all);

    editor = new Editor({
      element: editorContainer,
      extensions: [
        Placeholder.configure({
          placeholder: () => placeholder,
        }),
        StarterKit.configure({
          heading: {
            levels: [1, 2, 3],
            HTMLAttributes: {
              class: "tiptap-heading",
            },
          },
          codeBlock: false,
        }),
        CodeBlockLowlight.configure({
          lowlight,
        }),
        Typography.configure({}),
        Underline.configure({}),
        Link,
        Image,
        FileHandler.configure({
          allowBase64: true,
          allowedMimeTypes: ["image/*"],
          maxFileSize: 5 * 1024 * 1024,
          onDrop: (editor, files, pos) => {
            files.forEach(async (file) => {
              const src = await fileToBase64(file);
              editor.commands.insertContentAt(pos, {
                type: "image",
                attrs: { src },
              });
            });
          },
          onPaste: (editor, files) => {
            files.forEach(async (file) => {
              const src = await fileToBase64(file);
              editor.commands.insertContent({
                type: "image",
                attrs: { src },
              });
            });
          },
          onValidationError: (errors) => {
            errors.forEach((error) => {
              toast.error("Image validation error", {
                position: "bottom-right",
                description: error.reason,
              });
            });
          },
        }),
        ...appendIf(shiftEnterIsNewLine, shiftEnter),
        ...(ignoreEnter ? [IgnoreEnterExtension] : []),
        ...(disableDefaultExtensions
          ? []
          : [
              BubbleMenuExt.configure({
                element: bubbleMenuContainer,
              }),
              SlashCommandExtension.configure({}),
              ...(editable && !disableDragHandle
                ? [
                    GlobalDragHandle.configure({
                      dragHandleWidth: 20,
                    }),
                  ]
                : []),
              ...(ignoreCmdEnter ? [IgnoreCmdEnterExtension] : []),
            ]),
      ],
      autofocus,
      editable,
      onTransaction: () => {
        // eslint-disable-next-line no-self-assign
        editor = editor;
      },
      onUpdate: ({ editor }) => {
        editor = editor;
        onContentChange(editor.getJSON());
        // jsonStore.set({
        //   jsonContent: editor?.getJSON() ?? null,
        //   updatedByEditor: true,
        // });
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

    // const unsubscribe = jsonStore.subscribe((newJson) => {
    //   if (newJson.updatedByEditor) {
    //     json = newJson.jsonContent;
    //   }

    //   if (!newJson.updatedByEditor) {
    //     editor?.commands.setContent(newJson.jsonContent);
    //   }
    // });

    return () => {
      // unsubscribe();
      editor?.destroy();
    };
  });

  // $effect(() => {
  //   if (!json) return;
  //   untrack(() => jsonStore.set({ jsonContent: json, updatedByEditor: false }));
  // });
</script>

<div class="w-full {className}">
  {#if !disableDefaultExtensions}
    <div bind:this={bubbleMenuContainer}>
      <BubbleMenu {editor} />
    </div>
  {/if}

  {#if editable && editor}
    <LinkBubbleMenu {editor} />
  {/if}

  <div
    bind:this={editorContainer}
    class={cn("tiptapEditor w-full border-none focus:ring-0", {
      "pl-4": editable && !disableDragHandle && !fuckYourPadding,
    })}
    class:placeholder-all={!placeholderOnlyFirstLine}
    class:placeholder-first={placeholderOnlyFirstLine}
    class:smallerHeadings
  ></div>
</div>

<style>
  .tiptapEditor :global(.ProseMirror-focused) {
    outline: none;
  }

  .placeholder-all :global(.tiptap p.is-empty::before) {
    content: attr(data-placeholder);
    float: left;
    height: 0;
    pointer-events: none;
    @apply text-muted-foreground;
  }

  .placeholder-first :global(.tiptap p.is-editor-empty:first-child::before) {
    color: #adb5bd;
    content: attr(data-placeholder);
    float: left;
    height: 0;
    pointer-events: none;
  }

  .tiptapEditor :global(.tiptap-heading) {
    /* @apply text-muted-foreground; */
  }

  .smallerHeadings :global(h1.tiptap-heading) {
    &:not(:first-child) {
      @apply my-2;
    }

    @apply mb-2 text-2xl font-semibold;
  }

  .smallerHeadings :global(h2.tiptap-heading) {
    &:not(:first-child) {
      @apply my-2;
    }

    @apply mb-2 text-xl font-semibold;
  }

  .smallerHeadings :global(h3.tiptap-heading) {
    &:not(:first-child) {
      @apply my-2;
    }

    @apply mb-2 text-lg font-semibold;
  }

  .tiptapEditor :global(h1.tiptap-heading) {
    &:not(:first-child) {
      @apply my-2;
    }

    @apply mb-2 text-3xl font-semibold;
  }

  .tiptapEditor :global(h2.tiptap-heading) {
    &:not(:first-child) {
      @apply my-2;
    }

    @apply mb-2 text-2xl font-semibold;
  }

  .tiptapEditor :global(h3.tiptap-heading) {
    &:not(:first-child) {
      @apply my-2;
    }

    @apply mb-2 text-xl font-semibold;
  }

  .tiptapEditor :global(.tiptap blockquote) {
    @apply border-muted-foreground/50 border-l-4 pl-4 italic;
  }

  .tiptapEditor :global(ol) {
    &:not(:first-child) {
      @apply my-1;
    }

    @apply ml-2 list-decimal pl-4;
  }

  .tiptapEditor :global(ul) {
    &:not(:first-child) {
      @apply my-1;
    }

    @apply ml-2 list-disc pl-4;
  }

  .tiptapEditor :global(pre) {
    @apply bg-muted/70 my-2 rounded-lg p-4 text-sm;
  }

  .tiptapEditor :global(hr) {
    @apply border-primary/30 my-2;
  }

  .tiptapEditor :global(a) {
    @apply text-blue-400 underline;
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

  .tiptapEditor :global(.hljs-doctag),
  .tiptapEditor :global(.hljs-keyword),
  .tiptapEditor :global(.hljs-meta .hljs-keyword),
  .tiptapEditor :global(.hljs-template-tag),
  .tiptapEditor :global(.hljs-template-variable),
  .tiptapEditor :global(.hljs-type),
  .tiptapEditor :global(.hljs-variable.language_) {
    @apply text-red-400;
  }

  .tiptapEditor :global(.hljs-title),
  .tiptapEditor :global(.hljs-title.class_),
  .tiptapEditor :global(.hljs-title.class_.inherited__),
  .tiptapEditor :global(.hljs-title.function_) {
    @apply text-purple-400;
  }

  .tiptapEditor :global(.hljs-attr),
  .tiptapEditor :global(.hljs-attribute),
  .tiptapEditor :global(.hljs-literal),
  .tiptapEditor :global(.hljs-meta),
  .tiptapEditor :global(.hljs-number),
  .tiptapEditor :global(.hljs-operator),
  .tiptapEditor :global(.hljs-variable),
  .tiptapEditor :global(.hljs-selector-attr),
  .tiptapEditor :global(.hljs-selector-class),
  .tiptapEditor :global(.hljs-selector-id) {
    @apply text-cyan-400;
  }

  .tiptapEditor :global(.hljs-regexp),
  .tiptapEditor :global(.hljs-string),
  .tiptapEditor :global(.hljs-meta .hljs-string) {
    @apply text-blue-400;
  }

  .tiptapEditor :global(.hljs-built_in),
  .tiptapEditor :global(.hljs-symbol) {
    @apply text-orange-400;
  }

  .tiptapEditor :global(.hljs-comment),
  .tiptapEditor :global(.hljs-code),
  .tiptapEditor :global(.hljs-formula) {
    @apply text-muted-foreground;
  }

  .tiptapEditor :global(.hljs-name),
  .tiptapEditor :global(.hljs-quote),
  .tiptapEditor :global(.hljs-selector-tag),
  .tiptapEditor :global(.hljs-selector-pseudo) {
    @apply text-green-400;
  }

  .tiptapEditor :global(.hljs-subst) {
    @apply text-foreground;
  }

  .tiptapEditor :global(.hljs-section) {
    color: #005cc5;
    font-weight: bold;
  }

  .tiptapEditor :global(.hljs-bullet) {
    color: #735c0f;
  }

  .tiptapEditor :global(.hljs-emphasis) {
    color: #24292e;
    font-style: italic;
  }

  .tiptapEditor :global(.hljs-strong) {
    color: #24292e;
    font-weight: bold;
  }

  .tiptapEditor :global(.hljs-addition) {
    color: #22863a;
    background-color: #f0fff4;
  }

  .tiptapEditor :global(.hljs-deletion) {
    color: #b31d28;
    background-color: #ffeef0;
  }

  .tiptapEditor :global(.hljs-char.escape_),
  .tiptapEditor :global(.hljs-link),
  .tiptapEditor :global(.hljs-params),
  .tiptapEditor :global(.hljs-property),
  .tiptapEditor :global(.hljs-punctuation),
  .tiptapEditor :global(.hljs-tag) {
    /* purposely ignored */
  }
</style>
