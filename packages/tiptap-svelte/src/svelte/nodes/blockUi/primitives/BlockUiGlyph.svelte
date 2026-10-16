<script module lang="ts">
  import type {
    DeltaGlyph,
    StatusGlyph,
    ToneGlyph,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import ArrowDownRight from "@lucide/svelte/icons/arrow-down-right";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Ban from "@lucide/svelte/icons/ban";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import CircleCheckBig from "@lucide/svelte/icons/circle-check-big";
  import CircleDashed from "@lucide/svelte/icons/circle-dashed";
  import CircleDot from "@lucide/svelte/icons/circle-dot";
  import CircleMinus from "@lucide/svelte/icons/circle-minus";
  import CircleSlash from "@lucide/svelte/icons/circle-slash";
  import CircleX from "@lucide/svelte/icons/circle-x";
  import Info from "@lucide/svelte/icons/info";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Minus from "@lucide/svelte/icons/minus";
  import OctagonAlert from "@lucide/svelte/icons/octagon-alert";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";

  export type BlockUiGlyphName = ToneGlyph | StatusGlyph | DeltaGlyph;

  const GLYPHS = {
    info: Info,
    "circle-check": CircleCheck,
    "triangle-alert": TriangleAlert,
    "octagon-alert": OctagonAlert,
    "circle-dot": CircleDot,
    "circle-dashed": CircleDashed,
    "loader-circle": LoaderCircle,
    "circle-x": CircleX,
    "circle-check-big": CircleCheckBig,
    "circle-slash": CircleSlash,
    "circle-minus": CircleMinus,
    ban: Ban,
    "arrow-up-right": ArrowUpRight,
    "arrow-down-right": ArrowDownRight,
    minus: Minus,
  } as const satisfies { readonly [Name in BlockUiGlyphName]: typeof Info };
</script>

<script lang="ts">
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    name: BlockUiGlyphName;
    class?: string;
  }

  const { name, class: className }: Props = $props();

  const Glyph = $derived(GLYPHS[name]);
</script>

<Glyph class={cn("shrink-0", className)} aria-hidden="true" data-block-glyph={name} />
