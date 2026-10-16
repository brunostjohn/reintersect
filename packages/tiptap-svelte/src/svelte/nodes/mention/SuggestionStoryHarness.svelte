<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import {
    EditorIdExtension,
    type MentionSuggestionItem,
    REINTERSECT_MENTION_ID,
  } from "@reintersect/tiptap/isomorphic";
  import { Editor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { getAllContexts, onMount } from "svelte";
  import { EditorMention } from "./editorExtension.ts";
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
    | "pinnedApps"
    | "typedConversion"
    | "resolving"
    | "resolvesLater"
    | "crowded"
    | "crowdedTyped";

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
  const crowd: MentionSuggestionItem[] = [
    ...Array.from({ length: 500 }, (_, index) => ({
      id: `member-crowd-${index}`,
      type: "person" as const,
      text: `Teammate ${index + 1} Okafor`,
      subtitle: "Workspace member",
    })),
    ...Array.from({ length: 300 }, (_, index) => ({
      id: `circle-crowd-${index}`,
      type: "circle" as const,
      text: `Project ${index + 1}`,
      emoji: "🧭",
    })),
  ];
  const QUERIES: Record<StoryMode, string> = {
    loading: "",
    error: "project",
    empty: "",
    populated: "",
    pinned: "",
    pinnedFiltered: "rei",
    pinnedNoModel: "",
    pinnedApps: "",
    typedConversion: "",
    resolving: "",
    resolvesLater: "",
    crowded: "",
    crowdedTyped: "okafor",
  };
  const RESOLVE_DELAY_MS = 1200;
  const CROWDED_SEARCH_LIMIT = 40;

  const pinnedMode = $derived(
    mode === "pinned" ||
      mode === "pinnedFiltered" ||
      mode === "pinnedNoModel" ||
      mode === "pinnedApps" ||
      mode === "typedConversion",
  );
  const resolvingMode = $derived(mode === "resolving" || mode === "resolvesLater");
  const crowdedMode = $derived(mode === "crowded" || mode === "crowdedTyped");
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

  const apps: MentionPinnedItem[] = [
    {
      id: "install-deploys",
      type: "app",
      text: "Acme Deploys",
      imageUrl: "https://avatars.githubusercontent.com/u/9919?s=64",
      subtitle: "App",
      keywords: ["deploys"],
    },
    { id: "install-tracker", type: "app", text: "Tracker", subtitle: "App", keywords: ["tracker"] },
  ];

  setMentionPinnedItems({
    get items() {
      if (mode === "pinnedApps") return [reintersect, ...apps];

      return pinnedMode ? [reintersect] : [];
    },
  });

  const resolveItem = (item: MentionSuggestionItem) => {
    if (mode === "resolving")
      return new Promise<MentionSuggestionItem | undefined>(() => undefined);
    if (mode !== "resolvesLater") return undefined;

    return new Promise<MentionSuggestionItem | undefined>((resolve) => {
      setTimeout(() => resolve({ ...item, id: `${item.id}-resolved` }), RESOLVE_DELAY_MS);
    });
  };

  setMentionAdapter({
    resolveItem,
    getDefaultItems: () => ({
      items: [
        ...(mode === "populated" ? items : []),
        ...(pinnedMode || resolvingMode ? people : []),
        ...(crowdedMode ? crowd : []),
      ],
      loading: mode === "loading",
    }),
    search: (query) => {
      if (mode === "error") return Promise.reject(new Error("Story search unavailable"));
      if (crowdedMode) {
        return Promise.resolve(
          crowd
            .filter((item) => item.text.toLowerCase().includes(query.toLowerCase()))
            .slice(0, CROWDED_SEARCH_LIMIT),
        );
      }
      return Promise.resolve(
        people.filter((person) => person.text.toLowerCase().startsWith(query.toLowerCase())),
      );
    },
  });

  const contexts = new Map(getAllContexts());

  onMount(() => {
    const instance = new Editor({
      element: editorElement ?? null,
      extensions: [StarterKit, EditorIdExtension, EditorMention.configure({ contexts })],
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
