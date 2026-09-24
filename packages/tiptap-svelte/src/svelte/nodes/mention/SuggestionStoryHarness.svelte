<script lang="ts">
  import { EditorIdExtension, type MentionSuggestionItem } from "@reintersect/tiptap/isomorphic";
  import { Editor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { onMount } from "svelte";
  import Suggestion from "./Suggestion.svelte";
  import { setMentionAdapter } from "./searchContext";

  interface Props {
    mode: "loading" | "error" | "empty" | "populated";
  }

  const { mode }: Props = $props();

  let editor = $state<Editor>();
  let selected = $state("");
  const items: MentionSuggestionItem[] = Array.from({ length: 15 }, (_, index) => ({
    id: `circle-${index}`,
    type: "circle",
    text: `Project ${index + 1}`,
    emoji: "🧭",
  }));

  setMentionAdapter({
    getDefaultItems: () => ({
      items: mode === "populated" ? items : [],
      loading: mode === "loading",
    }),
    search: () => {
      if (mode === "error") return Promise.reject(new Error("Story search unavailable"));
      return Promise.resolve([]);
    },
    imageResolver: () => undefined,
  });

  onMount(() => {
    const instance = new Editor({ extensions: [StarterKit, EditorIdExtension] });
    editor = instance;
    return () => instance.destroy();
  });
</script>

<div class="max-w-sm space-y-3 p-4">
  <p class="text-sm text-muted-foreground">Scroll to a project, then tap to select it.</p>
  {#if editor}
    <Suggestion
      {editor}
      range={{ from: 1, to: 2 }}
      query={mode === "error" ? "project" : ""}
      text="@"
      items={[]}
      decorationNode={null}
      command={(item) => (selected = item.text ?? "")}
    />
  {/if}
  <p role="status" class="text-sm">{selected ? `Selected ${selected}` : "No selection"}</p>
</div>
