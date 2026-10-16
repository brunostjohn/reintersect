<script module lang="ts">
  import type { ListKind } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { LIST_GRID } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { Array, pipe, Record } from "effect";
  import { getContext } from "svelte";

  export type ListDensity = "regular" | "compact";

  interface ListGridContext {
    readonly kind: ListKind;
    readonly density: ListDensity;
  }

  const LIST_GRID_KEY: unique symbol = Symbol.for("@reintersect/tiptap/block-ui-list-grid");

  export const useListGrid = (): ListGridContext =>
    getContext<ListGridContext | undefined>(LIST_GRID_KEY) ?? {
      kind: "items",
      density: "regular",
    };

  const ELEMENT = {
    items: "ul",
    facts: "dl",
    steps: "ol",
    meta: "ul",
  } as const satisfies { readonly [Kind in ListKind]: string };

  const GRID_CLASS = {
    items:
      "-mx-2 -my-1 grid grid-cols-[auto_minmax(0,1fr)] @[320px]/list:grid-cols-[auto_minmax(0,1fr)_fit-content(var(--list-trailing-max))]",
    facts:
      "grid grid-cols-[minmax(0,1fr)] gap-x-[var(--list-column-gap)] gap-y-[var(--list-row-gap)] @[320px]/list:grid-cols-[fit-content(var(--list-label-max))_minmax(0,1fr)]",
    steps: "grid grid-cols-[auto_minmax(0,1fr)] gap-y-[var(--list-row-gap)]",
    meta: "flex flex-wrap items-start gap-y-[var(--list-row-gap)]",
  } as const satisfies { readonly [Kind in ListKind]: string };

  const COMPACT_FACTS_CLASS =
    "grid grid-cols-[minmax(0,1fr)] gap-x-[var(--list-column-gap)] gap-y-[var(--list-row-gap)] @[240px]/list:grid-cols-[fit-content(var(--list-label-max))_minmax(0,1fr)]";

  const gridClassOf = (kind: ListKind, density: ListDensity) =>
    kind === "facts" && density === "compact" ? COMPACT_FACTS_CLASS : GRID_CLASS[kind];

  const REVEALED_ROW_CLASS =
    "[&>[tabindex='-1']]:rounded-md [&>[tabindex='-1']:focus-visible]:outline-none [&>[tabindex='-1']:focus-visible]:ring-2 [&>[tabindex='-1']:focus-visible]:ring-inset [&>[tabindex='-1']:focus-visible]:ring-ring/60";

  const px = (value: number) => `${value}px`;

  const percent = (fraction: number) => `${fraction * 100}%`;

  const GRID_VARIABLES = {
    items: {
      "--list-leading": px(LIST_GRID.items.leadingPx),
      "--list-column-gap": px(LIST_GRID.items.columnGapPx),
      "--list-row-gap": px(LIST_GRID.items.rowGapPx),
      "--list-trailing-max": percent(LIST_GRID.items.trailingMaxFraction),
    },
    facts: {
      "--list-label-min": px(LIST_GRID.facts.labelMinPx),
      "--list-label-max": percent(LIST_GRID.facts.labelMaxFraction),
      "--list-column-gap": px(LIST_GRID.facts.columnGapPx),
      "--list-row-gap": px(LIST_GRID.facts.rowGapPx),
    },
    steps: {
      "--list-glyph": px(LIST_GRID.steps.glyphPx),
      "--list-connector-gap": px(LIST_GRID.steps.connectorGapPx),
      "--list-row-gap": px(LIST_GRID.steps.rowGapPx),
    },
    meta: {
      "--list-row-gap": px(LIST_GRID.meta.rowGapPx),
      "--list-separator": JSON.stringify(LIST_GRID.meta.separator),
    },
  } as const satisfies { readonly [Kind in ListKind]: Readonly<Record<string, string>> };

  const styleOf = (kind: ListKind) =>
    pipe(
      Record.toEntries<string, string>(GRID_VARIABLES[kind]),
      Array.map(([name, value]) => `${name}: ${value}`),
      Array.join("; "),
    );
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui/utils";
  import { setContext } from "svelte";

  interface Props {
    kind: ListKind;
    density?: ListDensity;
    id?: string;
    label?: string;
    children: Snippet;
  }

  const { kind, density = "regular", id, label, children }: Props = $props();

  setContext(LIST_GRID_KEY, {
    get kind() {
      return kind;
    },
    get density() {
      return density;
    },
  } satisfies ListGridContext);
</script>

<div class="@container/list min-w-0" data-list-grid={kind} data-list-density={density}>
  <svelte:element
    this={ELEMENT[kind]}
    {id}
    class={cn("m-0 min-w-0 list-none p-0", gridClassOf(kind, density), REVEALED_ROW_CLASS)}
    style={styleOf(kind)}
    aria-label={label}
  >
    {@render children()}
  </svelte:element>
</div>
