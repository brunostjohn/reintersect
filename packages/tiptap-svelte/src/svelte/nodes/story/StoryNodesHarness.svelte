<script module lang="ts">
  import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
  import type { StoryGateLabel } from "./types.ts";
  import { getBaseExtensions, STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic";
  import { getSchema } from "@tiptap/core";
  import { STORY_FIXTURE_GATE_LABELS } from "./storiesFixtures.ts";

  export type StoryNodesHarnessMode = "static" | "live" | "both";

  export type StoryNodesHarnessAudience = "resolved" | "loading" | "error" | "none";

  const BASE_EXTENSIONS = getBaseExtensions({ type: "story" });
  const SCHEMA = getSchema(BASE_EXTENSIONS);

  const REPLACED_BY_VIEWS = new Set<string>([
    STORY_NODE.title,
    STORY_NODE.region,
    STORY_NODE.privateSection,
    STORY_NODE.hiddenBlock,
    STORY_NODE.hiddenInline,
    STORY_GATE_MARK,
  ]);

  const pendingQuery = (status: "loading" | "error"): ReactiveQuery<StoryGateLabel> => ({
    current: undefined,
    status,
    stale: false,
    error: status === "error" ? new Error("offline") : undefined,
    details: { source: "static" },
  });
</script>

<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { Render } from "@humanspeak/svelte-render";
  import { Editor } from "@tiptap/core";
  import { Node } from "@tiptap/pm/model";
  import { Array } from "effect";
  import { getAllContexts, untrack } from "svelte";
  import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
  import { GateMark } from "#svelte/nodes/story/gate/extension.ts";
  import { HiddenBlock, HiddenInline } from "#svelte/nodes/story/hidden/extension.ts";
  import { PrivateSection } from "#svelte/nodes/story/privateSection/extension.ts";
  import { StoryRegion } from "#svelte/nodes/story/storyRegion/extension.ts";
  import { StoryTitle } from "#svelte/nodes/story/storyTitle/extension.ts";
  import { renderToSvelteComponent } from "#svelte/staticRenderer/svelteStaticRenderer.ts";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import { setStoryEditorAdapter } from "./adapter.ts";

  interface Props {
    content: JSONContent;
    mode?: StoryNodesHarnessMode;
    audience?: StoryNodesHarnessAudience;
    widen?: boolean;
    editable?: boolean;
  }

  const {
    content,
    mode = "both",
    audience = "resolved",
    widen = false,
    editable = true,
  }: Props = $props();

  let log = $state<ReadonlyArray<string>>([]);

  const gateQuery = (gate: string) =>
    audience === "loading" || audience === "error"
      ? pendingQuery(audience)
      : settledQuery(STORY_FIXTURE_GATE_LABELS[gate]);

  if (untrack(() => audience) !== "none") {
    setStoryEditorAdapter({
      storyId: "story-mobile-launch",
      audienceLabel: "Acme",
      useGateLabel: (gate) => gateQuery(gate()),
      agentNoun: {
        lower: "agent",
        lowerPlural: "agents",
        title: "Agent",
        titlePlural: "Agents",
        indefinite: "an agent",
      },
      widenGate: untrack(() => widen)
        ? ({ gate, blockIds }) => {
            log = [...log, `widenGate ${gate} ${blockIds.join(",")}`];
          }
        : undefined,
    });
  }

  const contexts = new Map(getAllContexts());

  const renderer = $derived(
    renderToSvelteComponent({
      content: Node.fromJSON(SCHEMA, content),
      extensions: BASE_EXTENSIONS,
    }),
  );

  const mountEditor = (element: HTMLDivElement) => {
    const editor = new Editor({
      element,
      editable: untrack(() => editable),
      injectCSS: false,
      content: untrack(() => content),
      editorProps: { attributes: { class: tiptapContentClass({ editable: true }) } },
      extensions: [
        ...Array.filter(BASE_EXTENSIONS, (extension) => !REPLACED_BY_VIEWS.has(extension.name)),
        StoryTitle.configure({ contexts }),
        StoryRegion.configure({ contexts }),
        PrivateSection.configure({ contexts }),
        HiddenBlock.configure({ contexts }),
        HiddenInline.configure({ contexts }),
        GateMark.configure({ contexts }),
      ],
    });

    return () => editor.destroy();
  };
</script>

<div class="flex w-full max-w-2xl flex-col gap-8 bg-background p-6 text-base text-foreground">
  {#if mode !== "live"}
    <section class="flex flex-col gap-2">
      {#if mode === "both"}
        <p class="m-0 text-xs font-medium text-muted-foreground">Static first paint</p>
      {/if}
      <div class={tiptapContentClass({})}><Render of={renderer} /></div>
    </section>
  {/if}

  {#if mode !== "static"}
    <section class="flex flex-col gap-2">
      {#if mode === "both"}
        <p class="m-0 text-xs font-medium text-muted-foreground">Live editor</p>
      {/if}
      <div {@attach mountEditor}></div>
    </section>
  {/if}

  {#if log.length > 0}
    <ol class="m-0 list-none p-0 font-mono text-xs text-muted-foreground">
      {#each log as entry, index (index)}
        <li>{entry}</li>
      {/each}
    </ol>
  {/if}
</div>
