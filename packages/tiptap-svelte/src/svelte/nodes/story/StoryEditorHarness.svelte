<script module lang="ts">
  import type { StoryAgentNoun } from "./types.ts";

  export type StoryEditorHarnessMode = "live" | "static" | "both";

  export type StoryEditorHarnessAction = "none" | "selectBody" | "slashAtEnd";

  const AGENT_NOUN: StoryAgentNoun = {
    lower: "agent",
    lowerPlural: "agents",
    title: "Agent",
    titlePlural: "Agents",
    indefinite: "an agent",
  };
</script>

<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import { untrack } from "svelte";
  import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
  import { createTiptap } from "#svelte/editor/createTiptap.svelte.ts";
  import Tiptap from "#svelte/editor/Tiptap.svelte";
  import { selectStoryField } from "#svelte/nodes/story/storyTitle/titleField.ts";
  import { setStoryEditorAdapter } from "./adapter.ts";
  import StoryEndSpace from "./StoryEndSpace.svelte";
  import StoryStaticBody from "./StoryStaticBody.svelte";
  import { STORY_FIXTURE_GATE_LABELS } from "./storiesFixtures.ts";
  import { lastBodyText, storyStage } from "./storyStage.ts";

  interface Props {
    content: JSONContent;
    mode?: StoryEditorHarnessMode;
    editable?: boolean;
    action?: StoryEditorHarnessAction;
  }

  const { content, mode = "live", editable = true, action = "none" }: Props = $props();

  setStoryEditorAdapter({
    storyId: "story-mobile-launch",
    audienceLabel: "Acme",
    useGateLabel: (gate) => settledQuery(STORY_FIXTURE_GATE_LABELS[gate()]),
    agentNoun: AGENT_NOUN,
    widenGate: () => undefined,
  });

  const tiptap = createTiptap({
    type: "story",
    placeholder: m.editor_stories_body_placeholder(),
    content: untrack(() => content),
    editable: untrack(() => editable),
  });

  $effect(() => {
    if (!tiptap.isAttached || action === "none") return;

    untrack(() => {
      const { editor } = tiptap;
      const { doc } = editor.state;
      const end = Option.getOrNull(lastBodyText(doc, storyStage(doc)));

      if (end === null) return;
      if (action === "selectBody") {
        editor.chain().focus().setTextSelection(end.from).run();
        selectStoryField(editor.state, editor.view.dispatch);
        return;
      }

      editor.chain().focus().setTextSelection(end.to).insertContent(" /").run();
    });
  });
</script>

<div
  class="flex w-full max-w-2xl flex-col gap-10 bg-background py-10 pe-6 ps-12 text-base text-foreground"
>
  {#if mode !== "live"}
    <div data-story-harness="static">
      <StoryStaticBody {content} memoKey="storybook:story-editor" />
      {#if editable}
        <StoryEndSpace {content} editor={null} />
      {/if}
    </div>
  {/if}

  {#if mode !== "static"}
    <div data-story-harness="live">
      <Tiptap controller={tiptap} fuckYourPadding />
      {#if editable}
        <StoryEndSpace {content} editor={tiptap.isAttached ? tiptap.editor : null} />
      {/if}
    </div>
  {/if}
</div>
