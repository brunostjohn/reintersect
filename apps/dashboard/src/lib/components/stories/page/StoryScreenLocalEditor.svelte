<script lang="ts">
  import type { TiptapController } from "@reintersect/tiptap-svelte";
  import type { Editor, JSONContent } from "@tiptap/core";
  import { getBaseExtensions } from "@reintersect/tiptap/isomorphic";
  import { STORY_FRAGMENT } from "@reintersect/tiptap/isomorphic/story/attrs";
  import { getSchema } from "@tiptap/core";
  import { prosemirrorJSONToYXmlFragment } from "@tiptap/y-tiptap";
  import { onDestroy, untrack } from "svelte";
  import { Awareness } from "y-protocols/awareness";
  import * as Y from "yjs";
  import StoryLiveEditor from "$lib/components/stories/document/StoryLiveEditor.svelte";
  import { SCREEN_VIEWER } from "./storyScreenFixtures";

  interface Props {
    content: JSONContent;
    onready: (controller: TiptapController | null) => void;
    readOnly?: boolean;
  }

  const { content, onready, readOnly = false }: Props = $props();

  const document = new Y.Doc();
  const awareness = new Awareness(document);
  const provider = { awareness, on: () => undefined, off: () => undefined };

  prosemirrorJSONToYXmlFragment(
    getSchema(getBaseExtensions({ type: "story" })),
    untrack(() => content),
    document.getXmlFragment(STORY_FRAGMENT),
  );

  onDestroy(() => {
    awareness.destroy();
    document.destroy();
  });

  const onEditor = (editor: Editor) => {
    if (untrack(() => readOnly)) editor.setEditable(false, false);

    return () => undefined;
  };
</script>

<StoryLiveEditor {document} {provider} user={SCREEN_VIEWER} {onready} {onEditor} />
