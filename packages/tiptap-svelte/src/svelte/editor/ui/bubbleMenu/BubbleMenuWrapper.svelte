<script lang="ts">
  import type { VirtualElement } from "@floating-ui/dom";
  import type { HTMLAttributes } from "svelte/elements";
  import { isTextSelection } from "@tiptap/core";
  import { BubbleMenuPlugin, type BubbleMenuPluginProps } from "@tiptap/extension-bubble-menu";
  import { Selection } from "@tiptap/pm/state";
  import { onMount } from "svelte";
  import { BUBBLE_MENU_Z_INDEX } from "./layer.ts";

  type Optional<T, K extends keyof T> = Pick<Partial<T>, K> & Omit<T, K>;

  type BubbleMenuProps = Optional<
    Omit<Optional<BubbleMenuPluginProps, "pluginKey">, "element">,
    "editor"
  > &
    HTMLAttributes<HTMLDivElement> & {
      onlyText?: boolean;
    };

  const {
    pluginKey = "bubbleMenu",
    editor,
    options,
    updateDelay,
    resizeDelay = 0,
    appendTo,
    getReferencedVirtualElement,
    shouldShow = null,
    onlyText = false,
    children,
    ...rest
  }: BubbleMenuProps = $props();

  let menuElement: HTMLDivElement | null = $state(null);
  let updateFrame: number | null = null;

  const schedulePositionUpdate = () => {
    if (updateFrame !== null) return;

    updateFrame = requestAnimationFrame(() => {
      updateFrame = null;

      if (!editor || editor.isDestroyed) return;

      editor.view.dispatch(editor.state.tr.setMeta(pluginKey, "updatePosition"));
    });
  };

  const keepElementUntabbable = (element: HTMLElement) => {
    element.tabIndex = -1;

    return new MutationObserver(() => {
      if (element.tabIndex !== -1) {
        element.tabIndex = -1;
      }
    });
  };

  const findScrollTarget = () => {
    let element = editor?.view.dom.parentElement;

    while (element) {
      const { overflow, overflowX, overflowY } = window.getComputedStyle(element);
      const canScroll = /(auto|scroll|overlay)/.test(`${overflow}${overflowX}${overflowY}`);

      if (
        canScroll &&
        (element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth)
      ) {
        return element;
      }

      element = element.parentElement;
    }

    return window;
  };

  const createSelectionVirtualElement = (): VirtualElement | null => {
    if (!editor) return null;

    const { from, to } = editor.state.selection;
    if (from === to) return null;

    try {
      const start = editor.view.domAtPos(from);
      const end = editor.view.domAtPos(to);
      const range = document.createRange();

      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);

      return {
        contextElement: editor.view.dom,
        getBoundingClientRect: () => range.getBoundingClientRect(),
        getClientRects: () => Array.from(range.getClientRects()),
      };
    } catch {
      return null;
    }
  };

  const menuIsOpen = () => menuElement?.isConnected === true;

  const collapseSelection = () => {
    if (!editor || editor.state.selection.empty) return;

    const selection = Selection.near(editor.state.doc.resolve(editor.state.selection.to));
    editor.view.dispatch(editor.state.tr.setSelection(selection));
  };

  const dismissOnOutsidePointerDown = (event: PointerEvent) => {
    if (!(editor && menuElement && menuIsOpen() && event.target instanceof Node)) return;
    if (editor.view.dom.contains(event.target) || menuElement.contains(event.target)) return;

    collapseSelection();
  };

  const dismissOnEscape = (event: KeyboardEvent) => {
    if (!(editor && menuElement && menuIsOpen() && event.key === "Escape")) return;
    if (!(event.target instanceof Node)) return;

    const fromMenu = menuElement.contains(event.target);
    if (!(fromMenu || editor.view.dom.contains(event.target))) return;

    event.preventDefault();
    event.stopPropagation();
    collapseSelection();

    if (fromMenu) {
      editor.view.focus();
    }
  };

  const shouldShowMenu = (
    props: Parameters<NonNullable<BubbleMenuPluginProps["shouldShow"]>>[0],
  ) => {
    const { doc, selection } = props.state;
    const menuHasFocus = menuElement?.contains(document.activeElement) === true;
    const hasEditorFocus = props.view.hasFocus() || menuHasFocus;
    const isEmptyTextBlock =
      doc.textBetween(props.from, props.to).length === 0 && isTextSelection(selection);

    if (!hasEditorFocus || selection.empty || isEmptyTextBlock || !props.editor.isEditable) {
      return false;
    }

    let isInCodeBlock = false;

    props.state.doc.nodesBetween(props.from, props.to, (node) => {
      if (node.type.name === "codeBlock") {
        isInCodeBlock = true;
        return false;
      }
    });

    if (isInCodeBlock) return false;

    if (onlyText && props.state.doc.textBetween(props.from, props.to).trim().length === 0) {
      return false;
    }

    if (onlyText) {
      const linkMarkType = props.state.schema.marks.link;
      let hasText = false;
      let isEntirelyLink = Boolean(linkMarkType);

      props.state.doc.nodesBetween(props.from, props.to, (node) => {
        if (!node.isText) return;

        hasText = true;
        if (!node.marks.some((mark) => mark.type === linkMarkType)) {
          isEntirelyLink = false;
        }
      });

      if (hasText && isEntirelyLink) return false;
    }

    const shouldShowResult = shouldShow?.(props) ?? true;

    if (shouldShowResult) {
      schedulePositionUpdate();
    }

    return shouldShowResult;
  };

  onMount(() => {
    if (!(editor && menuElement)) return;

    const element = menuElement;
    element.style.position = "absolute";
    element.style.visibility = "hidden";
    element.style.zIndex = String(BUBBLE_MENU_Z_INDEX);
    element.dataset.tiptapBubbleMenu = String(pluginKey);
    const tabIndexObserver = keepElementUntabbable(element);
    tabIndexObserver.observe(element, { attributeFilter: ["tabindex"] });
    element.remove();

    if (editor.isDestroyed) return;

    const mergedOptions = {
      inline: true,
      ...options,
      scrollTarget: options?.scrollTarget ?? findScrollTarget(),
    };

    editor.registerPlugin(
      BubbleMenuPlugin({
        updateDelay: updateDelay ?? 50,
        resizeDelay,
        appendTo,
        editor,
        element,
        getReferencedVirtualElement: getReferencedVirtualElement ?? createSelectionVirtualElement,
        options: mergedOptions,
        pluginKey,
        shouldShow: shouldShowMenu,
      }),
    );

    document.addEventListener("pointerdown", dismissOnOutsidePointerDown, true);
    editor.view.dom.addEventListener("keydown", dismissOnEscape, true);
    element.addEventListener("keydown", dismissOnEscape);

    schedulePositionUpdate();

    return () => {
      if (updateFrame !== null) {
        cancelAnimationFrame(updateFrame);
        updateFrame = null;
      }

      tabIndexObserver.disconnect();
      document.removeEventListener("pointerdown", dismissOnOutsidePointerDown, true);
      editor.view.dom.removeEventListener("keydown", dismissOnEscape, true);
      element.removeEventListener("keydown", dismissOnEscape);
      editor.unregisterPlugin(pluginKey);
      element.remove();
    };
  });
</script>

<div {...rest} bind:this={menuElement} tabindex="-1">
  {@render children?.()}
</div>
