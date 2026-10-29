<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import type { Attachment } from "svelte/attachments";
  import type { StoryGateChoice, StoryGateContent } from "#svelte/nodes/story/types.ts";
  import type { StoryBubbleMode, StoryPassageTarget } from "./types.ts";
  import Lock from "@lucide/svelte/icons/lock";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import WandSparkles from "@lucide/svelte/icons/wand-sparkles";
  import { m } from "@reintersect/copy/messages";
  import { cn, Tooltip, toggleVariants } from "@reintersect/ui";
  import { Option } from "effect";
  import { onMount } from "svelte";
  import { useContentMutations } from "#svelte/adapters/contentMutations.ts";
  import BubbleMenu from "#svelte/editor/ui/bubbleMenu/BubbleMenu.svelte";
  import MenuItemBase from "#svelte/editor/ui/bubbleMenu/items/MenuItemBase.svelte";
  import { BUBBLE_MENU_TOOLTIP_CLASS } from "#svelte/editor/ui/bubbleMenu/layer.ts";
  import { editorDerived } from "#svelte/editorState/editorDerived.svelte.ts";
  import { useStoryEditorAdapter } from "#svelte/nodes/story/adapter.ts";
  import GatePicker from "./GatePicker.svelte";
  import { narrowTarget } from "./narrowTarget.ts";
  import ReactPicker from "./ReactPicker.svelte";
  import SteerInput from "./SteerInput.svelte";
  import { passageTarget, storyBubbleMenuItems } from "./storyBubbleMenuItems.ts";

  const FORMAT: StoryBubbleMode = { kind: "format" };

  interface Props {
    editor: Editor;
    onLayout?: () => void;
  }

  const { editor, onLayout }: Props = $props();

  const adapter = useStoryEditorAdapter();
  const mutations = useContentMutations();
  const items = editorDerived({
    editor: () => editor,
    selector: ({ state }) =>
      storyBubbleMenuItems({ state, adapter, mutationsEnabled: mutations.enabled }),
  });

  let mode = $state.raw<StoryBubbleMode>(FORMAT);

  const hasStoryItems = $derived(items.current.react || items.current.makePrivate);
  const hasSteer = $derived(items.current.steer && adapter !== undefined);

  const relayout: Attachment<HTMLElement> = () => {
    onLayout?.();
  };

  const resetOnEditorSelection = () => {
    if (editor.view.hasFocus()) queueMicrotask(() => (mode = FORMAT));
  };

  onMount(() => {
    editor.on("selectionUpdate", resetOnEditorSelection);

    return () => {
      editor.off("selectionUpdate", resetOnEditorSelection);
    };
  });

  const openSteer = () => {
    const passage = passageTarget(editor.state);

    if (Option.isSome(passage)) mode = { kind: "steer", passage: passage.value };
  };

  const openReact = () => {
    const passage = passageTarget(editor.state);

    if (Option.isSome(passage)) mode = { kind: "react", passage: passage.value };
  };

  const openPrivate = () => {
    const target = narrowTarget(editor.state);

    if (Option.isSome(target)) mode = { kind: "private", target: target.value };
  };

  const back = () => {
    mode = FORMAT;
    editor.commands.focus();
  };

  const finish = () => {
    mode = FORMAT;
    editor.chain().focus().setTextSelection(editor.state.selection.to).run();
  };

  const steer = (passage: StoryPassageTarget, instruction: string) => {
    adapter?.steer?.({ ...passage, instruction });
    finish();
  };

  const react = (passage: StoryPassageTarget, emoji: string) => {
    adapter?.react?.({ ...passage, emoji });
    finish();
  };

  const narrow = (target: StoryGateContent, { gate }: StoryGateChoice) => {
    adapter?.narrowGate?.({ ...target, gate });
    finish();
  };
</script>

{#snippet steerItem()}
  {#if adapter}
    <Tooltip.Root delayDuration={500}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <button
            {...props}
            type="button"
            class={cn(
              toggleVariants({ variant: "default" }),
              "h-7 min-w-6 gap-1.5 px-2 text-[13px] font-medium hover:bg-muted/50 hover:text-primary",
            )}
            onclick={openSteer}
          >
            <WandSparkles class="pointer-events-none size-4" aria-hidden="true" />
            {m.editor_stories_bubble_steer()}
          </button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content class={BUBBLE_MENU_TOOLTIP_CLASS}>
        {m.editor_stories_bubble_steer_tooltip({ agent: adapter.agentNoun.title })}
      </Tooltip.Content>
    </Tooltip.Root>
  {/if}
{/snippet}

{#snippet storyItems()}
  {#if items.current.react}
    <MenuItemBase label={m.editor_stories_bubble_react()} icon={SmilePlus} onclick={openReact} />
  {/if}
  {#if items.current.makePrivate}
    <MenuItemBase label={m.editor_stories_private_title()} icon={Lock} onclick={openPrivate} />
  {/if}
{/snippet}

{#key mode.kind}
  <div class="story-bubble-swap" {@attach relayout}>
    {#if mode.kind === "steer" && adapter}
      {@const passage = mode.passage}
      <SteerInput
        agent={adapter.agentNoun.title}
        onSubmit={(instruction) => steer(passage, instruction)}
        onCancel={back}
      />
    {:else if mode.kind === "react"}
      {@const passage = mode.passage}
      <ReactPicker onPick={(emoji) => react(passage, emoji)} onCancel={back} />
    {:else if mode.kind === "private"}
      {@const target = mode.target}
      <GatePicker onPick={(choice) => narrow(target, choice)} onCancel={back} />
    {:else}
      <BubbleMenu
        {editor}
        leading={hasSteer ? steerItem : undefined}
        trailing={hasStoryItems ? storyItems : undefined}
      />
    {/if}
  </div>
{/key}

<style>
  .story-bubble-swap {
    animation: story-bubble-in 140ms cubic-bezier(0.2, 0, 0, 1);
  }

  @keyframes story-bubble-in {
    from {
      opacity: 0;
      transform: translateY(2px) scale(0.98);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .story-bubble-swap {
      animation: none;
    }
  }
</style>
