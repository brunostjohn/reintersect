<script lang="ts">
  import type { JSONContent, Editor as TiptapEditor } from "@tiptap/core";
  import type { HTMLAttributes } from "svelte/elements";
  import type { TiptapProps } from "./types";
  import { cn, IsPhone } from "@reintersect/ui";
  import { Editor } from "@tiptap/core";
  import { PersistedState, watch } from "runed";
  import { getAllContexts, untrack } from "svelte";
  import { isEmptyContent, trimJsonContent } from "#isomorphic/index.ts";
  import BubbleMenu from "#svelte/editor/ui/bubbleMenu/BubbleMenu.svelte";
  import BubbleMenuWrapper from "#svelte/editor/ui/bubbleMenu/BubbleMenuWrapper.svelte";
  import LinkBubbleMenu from "#svelte/editor/ui/linkMenu/LinkBubbleMenu.svelte";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import "../staticRenderer/tiptap.css";
  import { getSvelteExtensions } from "./extensions";
  import { splitter } from "./stateOriginSplitter.svelte";

  type Props = TiptapProps & Omit<HTMLAttributes<HTMLDivElement>, "autofocus">;

  let {
    class: className,
    autofocus = false,
    editable = true,
    compactProse = false,
    disableDragHandle = false,
    placeholder = "Start typing or press '/' for commands...",
    json = $bindable<JSONContent | null>(null),
    onFocusChange = () => {},
    onContentChange = () => {},
    onIgnoredEnter,
    onEscapeStart,
    onEscapeEnd,
    ignoreCmdEnter = false,
    ignoreEnter = false,
    disableDefaultExtensions = false,
    shiftEnterIsNewLine = false,
    fuckYourPadding = false,
    disableBubbleMenu = false,
    type,
    disableLinkBubbleMenu = false,
    scrollMargin = 80,
    scrollThreshold = 80,
    saveKey,
    ...rest
  }: Props = $props();

  let editor: Editor | null = $state.raw(null);
  let resolveReady: (editor: TiptapEditor) => void = () => {};
  const ready = new Promise<TiptapEditor>((resolve) => {
    resolveReady = resolve;
  });
  const isPhone = new IsPhone();

  const { set: editorSetContent } = splitter({
    originalGetter: () => json,
    originalSetter: (newValue) => (json = newValue),
    onchange: (newValue) => {
      if (!newValue) return;

      editor?.commands.setContent(newValue);
      onContentChange(newValue);
    },
  });

  const editorId = $props.id();
  let persistedContent = $state<PersistedState<JSONContent | null> | null>(null);

  watch([() => saveKey, () => editor], ([currentSaveKey, currentEditor]) => {
    if (!currentSaveKey) {
      persistedContent = null;
      return;
    }
    persistedContent = new PersistedState(`drafts::${currentSaveKey}`, null);
    currentEditor?.commands.setContent(persistedContent.current);
  });

  let editorRoot: HTMLDivElement | null = $state(null);
  let editorContainer: HTMLDivElement | null = $state(null);

  const getBubbleMenuAppendTarget = () =>
    editorRoot ?? editorContainer?.closest<HTMLElement>('[role="dialog"]') ?? document.body;

  const getLinkBubbleMenuAppendTarget = () =>
    editorContainer?.closest<HTMLElement>('[role="dialog"]') ?? document.body;

  export const focusEditor = (
    pos: "start" | "end" | undefined = undefined,
    options?: { scrollIntoView?: boolean },
  ) => {
    editor?.commands.focus(pos, options);
  };
  export const blurEditor = () => editor?.commands.blur();
  export const getContent = () => editor?.getJSON();
  export const getTrimmedContent = () => {
    const content = editor?.getJSON();
    return content ? trimJsonContent(content) : undefined;
  };
  export const isContentEmpty = () => isEmptyContent(editor?.getJSON());
  export const setContent = (content: JSONContent) => editor?.commands.setContent(content);
  export const clearContent = () => editor?.commands.setContent("");
  export const get = () => editor;
  export const waitUntilReady = () => (editor ? Promise.resolve(editor) : ready);
  export const isActive = (name: string) => editor?.isActive(name);
  export const isEmpty = () => editor?.isEmpty;
  export const getEditorId = () => editorId;
  export const scollIntoView = () => editorContainer?.scrollIntoView({ behavior: "smooth" });

  const contexts = getAllContexts();

  $effect(() => {
    untrack(() => {
      if (!editorContainer) return;

      editor = new Editor({
        element: editorContainer,
        editorProps: {
          scrollMargin,
          scrollThreshold,
        },
        extensions: [
          ...getSvelteExtensions({
            type,
            contexts,
            config: {
              editable,
              placeholder,
              editorId,
              onIgnoredEnter,
              onEscapeStart,
              onEscapeEnd,
              disableDefaultExtensions,
              ignoreCmdEnter,
              ignoreEnter,
              shiftEnterIsNewLine,
            },
          }),
        ],
        autofocus,
        editable,
        onTransaction: ({ transaction }) => {
          if (transaction.getMeta("blur")) return;
          // biome-ignore lint/correctness/noSelfAssign: this is tiptap being tiptap
          editor = editor;
        },
        onUpdate: ({ editor: updatedEditor }) => {
          // biome-ignore lint/correctness/noSelfAssign: this is tiptap being tiptap
          editor = editor;
          const content = updatedEditor.getJSON();
          editorSetContent(content);
          onContentChange(content);
          if (persistedContent) {
            persistedContent.current = content;
          }
        },
        onFocus: () => {
          onFocusChange(true);
        },
        onBlur: () => {
          onFocusChange(false);
        },
      });

      if (saveKey && !persistedContent) {
        persistedContent = new PersistedState(`drafts::${saveKey}`, null);
      }

      if (json) {
        editor.commands.setContent(json);
      } else if (persistedContent) {
        editor.commands.setContent(persistedContent.current);
      }

      resolveReady(editor);
    });

    return () => {
      untrack(() => editor?.destroy());
    };
  });

  watch(
    [() => scrollMargin, () => scrollThreshold],
    ([currentScrollMargin, currentScrollThreshold]) => {
      untrack(() => {
        editor?.setOptions({
          editorProps: {
            ...editor.options.editorProps,
            scrollMargin: currentScrollMargin,
            scrollThreshold: currentScrollThreshold,
          },
        });
      });
    },
  );
</script>

<div bind:this={editorRoot} {...rest} class="w-full {className}">
  {#if !(disableDefaultExtensions || disableBubbleMenu) && editable && editor && !isPhone.current && (type === "posts" || type === "comments")}
    <BubbleMenuWrapper
      {editor}
      onlyText
      pluginKey="formatBubbleMenu"
      appendTo={getBubbleMenuAppendTarget}
      options={{ strategy: "fixed" }}
    >
      <BubbleMenu {editor} />
    </BubbleMenuWrapper>
  {/if}

  {#if editable && editor && !disableLinkBubbleMenu && !isPhone.current}
    <LinkBubbleMenu {editor} appendTo={getLinkBubbleMenuAppendTarget} />
  {/if}

  <div
    bind:this={editorContainer}
    class={cn(
      tiptapContentClass({
        compactProse,
        contentType: type,
        editable,
        placeholder: "placeholder-first",
        readOnly: !editable,
      }),
      "w-full border-none focus:ring-0",
      { "pl-4": editable && !disableDragHandle && !fuckYourPadding },
    )}
  ></div>
</div>
