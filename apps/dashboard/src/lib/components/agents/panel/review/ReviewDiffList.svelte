<script lang="ts">
  import type {
    CodeViewOptions,
    CodeViewRenderedItem,
    FileDiffLoadedFiles,
    OnDiffLineClickProps,
    OnLineClickProps,
    SelectedLineRange,
  } from "@pierre/diffs";
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { ReviewAnnotation } from "./reviewAnnotations";
  import type {
    ReviewAnnotationSlot,
    ReviewFile,
    ReviewItem,
    ReviewLineRange,
    ReviewPatch,
  } from "./types.ts";
  import { CodeView } from "@pierre/diffs";
  import { mode } from "mode-watcher";
  import { flushSync, untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import ReviewItemSlots from "./ReviewItemSlots.svelte";
  import { reviewItems } from "./reviewItems";

  interface Props {
    files: ReadonlyArray<ReviewFile>;
    patchOf: (file: ReviewFile) => ReviewPatch | undefined;
    annotationsOf: (path: string) => ReadonlyArray<ReviewAnnotation>;
    collapsed: ReadonlySet<string>;
    canComment: boolean;
    loadFile?: (file: ReviewFile) => Promise<FileDiffLoadedFiles>;
    onToggle: (path: string) => void;
    onDraft: (path: string, range: ReviewLineRange) => void;
    onRendered: (paths: ReadonlyArray<string>) => void;
    annotation: Snippet<[ReviewAnnotation]>;
  }

  const {
    files,
    patchOf,
    annotationsOf,
    collapsed,
    canComment,
    loadFile,
    onToggle,
    onDraft,
    onRendered,
    annotation,
  }: Props = $props();

  type RenderedItem = CodeViewRenderedItem<ReviewAnnotationSlot>;

  interface ItemContext {
    readonly item: { readonly id: string };
  }

  const HEADER_HEIGHT_PX = 36;
  const NO_RENDERED: ReadonlyArray<RenderedItem> = [];
  const SCROLLER_CSS = `[data-code] {
  scrollbar-width: thin;
  scrollbar-color: hsl(var(--muted-foreground) / 0.3) transparent;
}

[data-diffs-header="custom"] {
  display: block;
}

[data-gutter-utility-slot] button,
[data-utility-button] {
  border-radius: 0.375rem;
}`;

  const touch = new MediaQuery("(hover: none)");
  const published = { items: new Map<string, ReviewItem>(), inEffect: 0 };

  let view = $state.raw<CodeView<ReviewAnnotationSlot>>();
  let rendered = $state.raw(NO_RENDERED);

  const filesByPath = $derived(new Map(files.map((file) => [file.path, file])));
  const items = $derived(
    reviewItems({ files, patchOf, annotationsOf, collapsed, previous: published.items }),
  );

  const draftFromRange = (path: string, range: SelectedLineRange) => {
    const side = range.endSide ?? range.side ?? "additions";
    const sameSide = (range.side ?? side) === side;
    const startLine = sameSide ? Math.min(range.start, range.end) : range.end;

    onDraft(path, { side, startLine, endLine: Math.max(range.start, range.end, startLine) });
    queueMicrotask(() => view?.clearSelectedLines());
  };

  const loadDiffFiles = (fileDiff: { readonly name: string }) => {
    const file = filesByPath.get(fileDiff.name);

    return file === undefined || loadFile === undefined
      ? Promise.reject(new Error("file is not in this review"))
      : loadFile(file);
  };

  const options = (): CodeViewOptions<ReviewAnnotationSlot> => ({
    theme: { dark: "pierre-dark", light: "pierre-light" },
    themeType: mode.current === "dark" ? "dark" : "light",
    diffStyle: "unified",
    diffIndicators: "bars",
    hunkSeparators: "line-info",
    lineDiffType: "word-alt",
    overflow: "scroll",
    expansionLineCount: 20,
    stickyHeaders: true,
    itemMetrics: { diffHeaderHeight: HEADER_HEIGHT_PX },
    layout: { paddingTop: 0, paddingBottom: 0, gap: 0 },
    lineHoverHighlight: canComment ? "number" : "disabled",
    enableGutterUtility: canComment && !touch.current,
    onGutterUtilityClick: (range: SelectedLineRange, { item }: ItemContext) =>
      draftFromRange(item.id, range),
    onLineNumberClick:
      canComment && touch.current
        ? (click: OnDiffLineClickProps | OnLineClickProps, { item }: ItemContext) =>
            onDraft(item.id, {
              side: "annotationSide" in click ? click.annotationSide : "additions",
              startLine: click.lineNumber,
              endLine: click.lineNumber,
            })
        : undefined,
    loadDiffFiles: loadFile === undefined ? undefined : loadDiffFiles,
    renderCustomHeader: () => undefined,
    unsafeCSS: SCROLLER_CSS,
  });

  const publishing = (run: () => void) => {
    published.inEffect += 1;

    try {
      run();
    } finally {
      published.inEffect -= 1;
    }
  };

  const mount: Attachment<HTMLDivElement> = (node) => {
    const instance = new CodeView<ReviewAnnotationSlot>(untrack(options), undefined, true);

    publishing(() => {
      instance.setup(node);
      instance.setSlotCoordinator({
        hasHeaderRenderers: true,
        hasAnnotationRenderer: true,
        hasGutterRenderer: false,
        onSnapshotChange: (snapshot) => {
          rendered = snapshot?.items ?? NO_RENDERED;
          if (published.inEffect === 0) flushSync();
        },
      });
    });
    view = instance;

    return () => {
      instance.cleanUp();
      published.items = new Map();
      rendered = NO_RENDERED;
      if (view === instance) view = undefined;
    };
  };

  $effect(() => {
    const instance = view;
    const next = options();

    if (instance === undefined) return;

    untrack(() =>
      publishing(() => {
        instance.setOptions(next);
        instance.render(true);
      }),
    );
  });

  $effect(() => {
    const instance = view;
    const next = items;

    if (instance === undefined) return;

    const unchanged =
      next.length === published.items.size &&
      next.every((item) => published.items.get(item.id) === item);

    if (unchanged) return;

    untrack(() =>
      publishing(() => {
        instance.setItems([...next]);
        published.items = new Map(next.map((item) => [item.id, item]));
        instance.render(true);
      }),
    );
  });

  $effect(() => {
    const paths = rendered.map(({ id }) => id);

    untrack(() => onRendered(paths));
  });

  export const scrollToFile = (path: string) => {
    view?.scrollTo({ type: "item", id: path, align: "start" });
  };
</script>

<div
  {@attach mount}
  class="h-full min-h-0 overflow-y-auto overscroll-contain text-[13px] [--diffs-font-family:theme(fontFamily.mono)] [--diffs-header-font-family:theme(fontFamily.sans)]"
  data-review-scroller
></div>

<div hidden>
  {#each rendered as item (item.id)}
    {@const file = filesByPath.get(item.id)}
    {#if file !== undefined}
      <ReviewItemSlots
        host={item.element}
        {file}
        patch={patchOf(file)}
        collapsed={item.item.collapsed === true}
        annotations={annotationsOf(file.path)}
        onToggle={() => onToggle(file.path)}
        {annotation}
      />
    {/if}
  {/each}
</div>
