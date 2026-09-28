<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import {
    EditorIdExtension,
    type MentionSuggestionItem,
    REINTERSECT_MENTION_ID,
  } from "@reintersect/tiptap/isomorphic";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { Editor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { getAllContexts, onMount, setContext } from "svelte";
  import { Mention } from "./extension.ts";
  import { type MentionPinnedItem, setMentionPinnedItems } from "./pinnedItems";
  import Suggestion from "./Suggestion.svelte";
  import { setMentionAdapter } from "./searchContext";

  type StoryMode =
    | "loading"
    | "error"
    | "empty"
    | "populated"
    | "pinned"
    | "pinnedFiltered"
    | "pinnedNoModel"
    | "typedConversion";

  interface Props {
    mode: StoryMode;
  }

  const { mode }: Props = $props();

  let editor = $state<Editor>();
  let editorElement = $state<HTMLElement>();
  let selected = $state("");
  const items: MentionSuggestionItem[] = Array.from({ length: 15 }, (_, index) => ({
    id: `circle-${index}`,
    type: "circle",
    text: `Project ${index + 1}`,
    emoji: "🧭",
  }));
  const people: MentionSuggestionItem[] = [
    { id: "member-reina", type: "person", text: "Reina Okafor", subtitle: "Design systems" },
    { id: "member-ada", type: "person", text: "Ada Lovelace", subtitle: "Platform" },
  ];
  const QUERIES: Record<StoryMode, string> = {
    loading: "",
    error: "project",
    empty: "",
    populated: "",
    pinned: "",
    pinnedFiltered: "rei",
    pinnedNoModel: "",
    typedConversion: "",
  };

  const pinnedMode = $derived(
    mode === "pinned" ||
      mode === "pinnedFiltered" ||
      mode === "pinnedNoModel" ||
      mode === "typedConversion",
  );
  const reintersect: MentionPinnedItem = $derived({
    id: REINTERSECT_MENTION_ID,
    type: "reintersect",
    text: m.common_labels_reintersect(),
    subtitle:
      mode === "pinnedNoModel"
        ? m.mentions_reintersect_subtitle_no_model()
        : m.mentions_reintersect_subtitle(),
    keywords: ["rei", "reintersect"],
  });

  setContext(ZERO_CONTEXT_KEY, { context: { memberId: "member-story" } });

  setMentionPinnedItems({
    get items() {
      return pinnedMode ? [reintersect] : [];
    },
  });

  setMentionAdapter({
    getDefaultItems: () => ({
      items: [...(mode === "populated" ? items : []), ...(pinnedMode ? people : [])],
      loading: mode === "loading",
    }),
    search: (query) => {
      if (mode === "error") return Promise.reject(new Error("Story search unavailable"));
      return Promise.resolve(
        people.filter((person) => person.text.toLowerCase().startsWith(query.toLowerCase())),
      );
    },
    imageResolver: () => undefined,
  });

  const contexts = new Map(getAllContexts());

  onMount(() => {
    const instance = new Editor({
      element: editorElement ?? null,
      extensions: [StarterKit, EditorIdExtension, Mention.configure({ contexts })],
    });
    editor = instance;
    return () => instance.destroy();
  });
</script>

<div class="max-w-sm space-y-3 p-4">
  <p class="text-sm text-muted-foreground">Scroll to a project, then tap to select it.</p>
  {#if mode === "typedConversion"}
    <div bind:this={editorElement} class="rounded-md border p-2 text-sm"></div>
  {:else if editor}
    <Suggestion
      {editor}
      range={{ from: 1, to: 2 }}
      query={QUERIES[mode]}
      text="@"
      items={[]}
      decorationNode={null}
      command={(item) => (selected = item.text ?? "")}
    />
  {/if}
  <p role="status" class="text-sm">{selected ? `Selected ${selected}` : "No selection"}</p>
</div>
