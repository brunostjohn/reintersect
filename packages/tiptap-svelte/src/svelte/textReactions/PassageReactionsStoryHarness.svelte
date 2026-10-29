<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { AnchorHighlightEntry } from "#svelte/staticRenderer/anchorHighlights.ts";
  import { getBaseExtensions } from "@reintersect/tiptap/isomorphic";
  import { Editor } from "@tiptap/core";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import { createEditorAnchorController } from "./editorAnchorController.ts";
  import { PassageAnchors } from "./passageAnchorState.ts";

  interface Props {
    content: JSONContent;
    entries: ReadonlyArray<AnchorHighlightEntry>;
  }

  const { content, entries }: Props = $props();

  let hit = $state<string | null>(null);
  let resolvedKeys = $state.raw<ReadonlyArray<string>>([]);

  const unresolvedKeys = $derived(
    Array.filter(
      Array.map(entries, ({ key }) => key),
      (key) => !resolvedKeys.includes(key),
    ),
  );

  const mountEditor = (element: HTMLDivElement) => {
    const editor = new Editor({
      element,
      injectCSS: false,
      content: untrack(() => content),
      editorProps: { attributes: { class: tiptapContentClass({ editable: true }) } },
      extensions: [...getBaseExtensions({ type: "story" }), PassageAnchors],
    });
    const controller = createEditorAnchorController({
      editor,
      onResolvedChange: (resolved) => {
        resolvedKeys = Array.map(resolved, ({ key }) => key);
      },
    });
    const onpointermove = (event: PointerEvent) => {
      hit = controller.hitTest(event.clientX, event.clientY);
      controller.setActive(hit);
    };
    const onpointerleave = () => {
      hit = null;
      controller.setActive(null);
    };

    controller.setEntries(untrack(() => entries));
    resolvedKeys = Array.map(controller.resolved, ({ key }) => key);
    element.addEventListener("pointermove", onpointermove);
    element.addEventListener("pointerleave", onpointerleave);

    return () => {
      element.removeEventListener("pointermove", onpointermove);
      element.removeEventListener("pointerleave", onpointerleave);
      controller.destroy();
      editor.destroy();
    };
  };
</script>

<div class="flex w-full max-w-2xl flex-col gap-6 bg-background p-6 text-base text-foreground">
  <div {@attach mountEditor}></div>

  <dl class="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-xs text-muted-foreground">
    <dt>Under pointer</dt>
    <dd class="m-0">{hit ?? "none"}</dd>
    <dt>Resolved</dt>
    <dd class="m-0">{resolvedKeys.join(", ") || "none"}</dd>
    <dt>Unresolved</dt>
    <dd class="m-0">{unresolvedKeys.join(", ") || "none"}</dd>
  </dl>
</div>
