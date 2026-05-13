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
    children,
    ...rest
  }: BubbleMenuProps = $props();

  let menuElement: HTMLDivElement | null = $state(null);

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
      {@render children?.()}
    </div>
  </Portal>
{/if}
