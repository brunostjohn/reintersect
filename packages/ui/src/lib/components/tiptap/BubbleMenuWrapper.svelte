<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { BubbleMenuPlugin, type BubbleMenuPluginProps } from "@tiptap/extension-bubble-menu";
  import { onMount } from "svelte";
  import Portal from "svelte-portal";

  type Optional<T, K extends keyof T> = Pick<Partial<T>, K> & Omit<T, K>;

  type BubbleMenuProps = Optional<
    Omit<Optional<BubbleMenuPluginProps, "pluginKey">, "element">,
    "editor"
  > &
    HTMLAttributes<HTMLDivElement>;

  const {
    pluginKey = "bubbleMenu",
    editor,
    updateDelay,
    shouldShow = null,
    // this doesn't exist anymore, gotta fix
    // tippyOptions,
    children,
    ...rest
  }: BubbleMenuProps = $props();

  let menuElement: HTMLDivElement | null = $state(null);
  // let renderChildren = $state(false);

  onMount(() => {
    if (!editor) return;
    const element = document.createElement("div");
    element.style.visibility = "hidden";
    element.style.position = "absolute";
    element.dataset.linkBubbleMenu = "true";
    document.body.appendChild(element);

    menuElement = element;

    const plugin = BubbleMenuPlugin({
      updateDelay,
      editor,
      element,
      pluginKey,
      shouldShow,
      // tippyOptions: {
      //   ...tippyOptions,
      //   onHidden: (i) => {
      //     // slightly mid trick to force the children to be rendered
      //     renderChildren = false;
      //     tippyOptions?.onHidden?.(i);
      //   },
      //   onShow: (i) => {
      //     // slightly mid trick to force the children to be rendered
      //     renderChildren = true;
      //     tippyOptions?.onShow?.(i);
      //   },
      // },
    });

    editor.registerPlugin(plugin);

    return () => {
      if (menuElement) {
        menuElement.remove();
        menuElement = null;
      }

      editor?.unregisterPlugin(pluginKey);
      window.requestAnimationFrame(() => {
        if (menuElement?.parentNode) {
          menuElement.parentNode.removeChild(menuElement);
        }
      });
    };
  });
</script>

{#if menuElement}
  <Portal target={menuElement}>
    <div {...rest}>
      <!-- {#if renderChildren} -->
      {@render children?.()}
      <!-- {/if} -->
    </div>
  </Portal>
{/if}
