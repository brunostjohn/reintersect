<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import type { BubbleMenuPluginProps } from "@tiptap/extension-bubble-menu";
  import { CellSelection } from "@tiptap/pm/tables";
  import BubbleMenuWrapper from "#svelte/editor/ui/bubbleMenu/BubbleMenuWrapper.svelte";
  import StoryBubblePanel from "./StoryBubblePanel.svelte";
  import { storyBubbleMenuShows } from "./storyBubbleMenuItems.ts";

  const PLUGIN_KEY = "storyBubbleMenu";

  interface Props {
    editor: Editor;
    appendTo?: BubbleMenuPluginProps["appendTo"];
    options?: BubbleMenuPluginProps["options"];
  }

  const { editor, appendTo, options }: Props = $props();

  const shouldShow: NonNullable<BubbleMenuPluginProps["shouldShow"]> = ({ state }) =>
    !(state.selection instanceof CellSelection) && storyBubbleMenuShows(state);

  const relayout = () => {
    if (editor.isDestroyed) return;

    editor.view.dispatch(editor.state.tr.setMeta(PLUGIN_KEY, "updatePosition"));
  };
</script>

<BubbleMenuWrapper {editor} onlyText pluginKey={PLUGIN_KEY} {appendTo} {options} {shouldShow}>
  <StoryBubblePanel {editor} onLayout={relayout} />
</BubbleMenuWrapper>
