<script lang="ts">
  import type { BubbleMenuPluginProps } from "@tiptap/extension-bubble-menu";
  import type { HTMLAttributes } from "svelte/elements";
  import type { TiptapController } from "./createTiptap.svelte";
  import { cn, IsPhone, KeyboardInset, VIEWPORT_FRAME_TRANSITION_MS } from "@reintersect/ui";
  import { CellSelection } from "@tiptap/pm/tables";
  import { watch } from "runed";
  import { onDestroy, tick, untrack } from "svelte";
  import BubbleMenu from "#svelte/editor/ui/bubbleMenu/BubbleMenu.svelte";
  import BubbleMenuWrapper from "#svelte/editor/ui/bubbleMenu/BubbleMenuWrapper.svelte";
  import LinkBubbleMenu from "#svelte/editor/ui/linkMenu/LinkBubbleMenu.svelte";
  import StoryBubbleMenu from "#svelte/editor/ui/storyBubbleMenu/StoryBubbleMenu.svelte";
  import GalleryHost from "#svelte/nodes/image/gallery/GalleryHost.svelte";
  import TableBar from "#svelte/nodes/table/TableBar.svelte";
  import TableEdgeAdd from "#svelte/nodes/table/TableEdgeAdd.svelte";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import "../staticRenderer/tiptap.css";

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, "autofocus"> {
    controller: TiptapController;
    class?: string;
    compactProse?: boolean;
    disableDragHandle?: boolean;
    fuckYourPadding?: boolean;
    disableBubbleMenu?: boolean;
    disableLinkBubbleMenu?: boolean;
  }

  const {
    controller,
    class: className,
    compactProse = false,
    disableDragHandle = false,
    fuckYourPadding = false,
    disableBubbleMenu = false,
    disableLinkBubbleMenu = false,
    ...rest
  }: Props = $props();

  const FRAME_SETTLE_SLACK_MS = 32;
  const isPhone = new IsPhone();
  const keyboardInset = new KeyboardInset();

  let editorRoot: HTMLDivElement | null = $state(null);
  let editorContainer: HTMLDivElement | null = $state(null);
  let selectedOnce = $state(false);

  $effect(() => {
    if (!controller.isAttached || selectedOnce) return;

    const { editor } = controller;
    const markSelected = () => {
      if (!editor.state.selection.empty) queueMicrotask(() => (selectedOnce = true));
    };

    markSelected();
    editor.on("selectionUpdate", markSelected);
    return () => {
      editor.off("selectionUpdate", markSelected);
    };
  });

  const fixedBubbleMenuOptions = {
    strategy: "fixed",
  } satisfies BubbleMenuPluginProps["options"];

  const getBubbleMenuAppendTarget = () => editorRoot ?? document.body;

  const outsideCellSelection: NonNullable<BubbleMenuPluginProps["shouldShow"]> = ({ state }) =>
    !(state.selection instanceof CellSelection);

  const getBubbleMenuOptions = () => {
    const editorElement = controller.editor.view.dom;
    if (editorElement.closest('[role="dialog"]')) return fixedBubbleMenuOptions;

    const mainContent = editorElement.closest<HTMLElement>("#main-content");
    if (!mainContent) return fixedBubbleMenuOptions;

    const collisionOptions = { boundary: mainContent, padding: 8 };

    return {
      ...fixedBubbleMenuOptions,
      flip: collisionOptions,
      shift: collisionOptions,
    };
  };

  const attachEditor = (element: HTMLElement) => {
    // untrack: attach() reads and writes the controller's attachment state, which must not
    // become a dependency of the attachment's effect.
    untrack(() => controller.attach(element));
    return () => controller.detach(element);
  };

  const scrollSelection = () => {
    if (!editorRoot?.isConnected) return;
    if (isPhone.current && keyboardInset.scrollPadding > 0 && controller.isFocused) {
      controller.editor.commands.scrollIntoView();
    }
  };

  const pendingScroll: { windowRef: Window | null; frame: number; timer: number } = {
    windowRef: null,
    frame: 0,
    timer: 0,
  };

  const cancelPendingScroll = () => {
    pendingScroll.windowRef?.cancelAnimationFrame(pendingScroll.frame);
    pendingScroll.windowRef?.clearTimeout(pendingScroll.timer);
    pendingScroll.windowRef = null;
  };

  const scrollSelectionIntoView = () => {
    if (!(isPhone.current && keyboardInset.scrollPadding > 0)) return;

    void tick().then(() => {
      scrollSelection();
      const windowRef = editorRoot?.ownerDocument.defaultView;
      if (!windowRef) return;

      cancelPendingScroll();
      pendingScroll.windowRef = windowRef;
      pendingScroll.frame = windowRef.requestAnimationFrame(scrollSelection);
      pendingScroll.timer = windowRef.setTimeout(
        scrollSelection,
        VIEWPORT_FRAME_TRANSITION_MS + FRAME_SETTLE_SLACK_MS,
      );
    });
  };

  onDestroy(cancelPendingScroll);

  watch(
    () => isPhone.current && keyboardInset.scrollPadding > 0,
    (keyboardIsOpen, keyboardWasOpen) => {
      if (keyboardIsOpen && !keyboardWasOpen) scrollSelectionIntoView();
    },
  );
</script>

<div bind:this={editorRoot} {...rest} class="w-full {className}">
  {#if selectedOnce && controller.isAttached && controller.editable && controller.hasDefaultExtensions && !disableBubbleMenu && !isPhone.current && (controller.type === "posts" || controller.type === "comments" || controller.type === "messages")}
    <BubbleMenuWrapper
      editor={controller.editor}
      onlyText
      pluginKey="formatBubbleMenu"
      appendTo={getBubbleMenuAppendTarget}
      options={getBubbleMenuOptions()}
      shouldShow={outsideCellSelection}
    >
      <BubbleMenu editor={controller.editor} />
    </BubbleMenuWrapper>
  {/if}

  {#if selectedOnce && controller.isAttached && controller.editable && controller.hasDefaultExtensions && !disableBubbleMenu && !isPhone.current && controller.type === "story"}
    <StoryBubbleMenu
      editor={controller.editor}
      appendTo={getBubbleMenuAppendTarget}
      options={getBubbleMenuOptions()}
    />
  {/if}

  {#if controller.isAttached && controller.editable && controller.hasDefaultExtensions && (controller.type === "posts" || controller.type === "comments")}
    <TableBar editor={controller.editor} formatMenu={!(disableBubbleMenu || isPhone.current)} />
    <TableEdgeAdd editor={controller.editor} />
  {/if}

  {#if selectedOnce && controller.isAttached && controller.editable && !disableLinkBubbleMenu && !isPhone.current}
    <LinkBubbleMenu
      editor={controller.editor}
      appendTo={getBubbleMenuAppendTarget}
      options={getBubbleMenuOptions()}
    />
  {/if}

  <div
    bind:this={editorContainer}
    {@attach attachEditor}
    onfocusin={scrollSelectionIntoView}
    class={cn(
      tiptapContentClass({
        compactProse,
        contentType: controller.type,
        editable: controller.editable,
        placeholder: "placeholder-first",
        readOnly: !controller.editable,
      }),
      "w-full border-none focus:ring-0",
      { "pl-4": controller.editable && !disableDragHandle && !fuckYourPadding },
    )}
  ></div>
</div>

<GalleryHost gallery={controller.imageGallery} />
