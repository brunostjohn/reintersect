<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import CheckIcon from "@lucide/svelte/icons/check";
  import CopyIcon from "@lucide/svelte/icons/copy";
  import { FileDiff, parsePatchFiles } from "@pierre/diffs";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    patch: string;
    path: string;
    additions?: number;
    deletions?: number;
  }

  interface DiffViewInput {
    patch: string;
    path: string;
  }

  const { patch, path, additions, deletions }: Props = $props();

  let container = $state<HTMLElement>();
  let renderer = $state.raw<FileDiff>();
  let copied = $state(false);

  const SCROLLER = "[data-code]";

  const SCROLLER_CSS = `[data-diff] {
  border-bottom-left-radius: calc(0.5rem - 1px);
  border-bottom-right-radius: calc(0.5rem - 1px);
}

[data-code] {
  max-height: 24rem;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: auto;
  border-bottom-left-radius: calc(0.5rem - 1px);
  border-bottom-right-radius: calc(0.5rem - 1px);
}

[data-code]::-webkit-scrollbar {
  width: var(--diffs-scrollbar-gutter);
  height: var(--diffs-scrollbar-gutter);
}

[data-code]::-webkit-scrollbar-thumb {
  background-color: hsl(var(--muted-foreground) / 0.3);
}

[data-diff]:hover [data-code]::-webkit-scrollbar-thumb {
  background-color: hsl(var(--muted-foreground) / 0.45);
}

[data-code]::-webkit-scrollbar-corner {
  background-color: transparent;
}

@supports ((-moz-appearance: none)) {
  [data-code] {
    scrollbar-color: hsl(var(--muted-foreground) / 0.3) transparent;
  }
}

[data-code]:focus-visible {
  outline: 2px solid hsl(var(--ring));
  outline-offset: -2px;
}`;

  const adoptScroller = (node: HTMLElement) => {
    const scroller = node.shadowRoot?.querySelector(SCROLLER);

    if (!(scroller instanceof HTMLElement)) return;

    scroller.tabIndex = 0;
    scroller.setAttribute("role", "group");
    scroller.setAttribute("aria-label", m.agents_activity_diff_scroller_label({ path }));
  };

  const OPTIONS = {
    diffIndicators: "classic",
    diffStyle: "unified",
    disableFileHeader: true,
    hunkSeparators: "line-info",
    lineDiffType: "word-alt",
    onPostRender: (node: HTMLElement) => adoptScroller(node),
    overflow: "scroll",
    themeType: "system",
    unsafeCSS: SCROLLER_CSS,
  } as const;

  const patchCacheKey = (value: string) =>
    Array.from(value)
      .reduce((hash, character) => (hash * 31 + character.charCodeAt(0)) % 2_147_483_647, 0)
      .toString(36);

  const getFileDiff = ({ patch: nextPatch, path: nextPath }: DiffViewInput) =>
    parsePatchFiles(nextPatch, `${nextPath}:${patchCacheKey(nextPatch)}`)
      .flatMap(({ files }) => files)
      .at(0);

  const diffView: Attachment<HTMLElement> = (node) => {
    const instance = new FileDiff(OPTIONS, undefined, true);

    container = node;
    renderer = instance;

    return () => {
      instance.cleanUp();
      node.shadowRoot?.replaceChildren();
      node.replaceChildren();
      if (renderer === instance) renderer = undefined;
      if (container === node) container = undefined;
    };
  };

  $effect(() => {
    const instance = renderer;
    const node = container;
    const fileDiff = getFileDiff({ patch, path });

    if (!(instance && node && fileDiff)) return;

    instance.render({ fileDiff, fileContainer: node, forceRender: true });
  });

  $effect(() => {
    if (!copied) return;

    const timer = setTimeout(() => (copied = false), 1500);

    return () => clearTimeout(timer);
  });

  const copyPatch = async () => {
    try {
      await navigator.clipboard.writeText(patch);
      copied = true;
    } catch {
      copied = false;
    }
  };
</script>

<div class="border-card-foreground/15 my-4 overflow-hidden rounded-lg border">
  <div class="border-card-foreground/10 bg-muted flex items-center gap-2 border-b px-3 py-1.5">
    <code class="text-foreground min-w-0 flex-1 truncate font-mono text-xs" title={path}>
      {path}
    </code>

    {#if additions !== undefined && additions > 0}
      <span class="font-mono text-xs text-emerald-600 tabular-nums dark:text-emerald-400">
        +{additions}
      </span>
    {/if}

    {#if deletions !== undefined && deletions > 0}
      <span class="font-mono text-xs text-red-600 tabular-nums dark:text-red-400">
        −{deletions}
      </span>
    {/if}

    <button
      type="button"
      aria-label={m.agents_activity_diff_copy_patch()}
      class="text-muted-foreground hover:text-foreground shrink-0 transition-colors"
      onclick={copyPatch}
    >
      {#if copied}
        <CheckIcon class="size-3.5" />
      {:else}
        <CopyIcon class="size-3.5" />
      {/if}
    </button>
  </div>

  <diffs-container
    {@attach diffView}
    class="bg-muted/70 block text-sm leading-[1.6] [--diffs-font-size:0.875rem] [--diffs-gap-block:0.75rem] [--diffs-gap-inline:0.75rem] [--diffs-line-height:1.4rem]"
    data-file-diff={path}
    style="--diffs-light-bg: hsl(var(--muted)); --diffs-dark-bg: hsl(var(--muted));"
  ></diffs-container>
</div>
