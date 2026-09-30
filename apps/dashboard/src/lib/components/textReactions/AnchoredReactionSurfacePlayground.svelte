<script lang="ts">
  import type { TextAnchor } from "@reintersect/tiptap/isomorphic";
  import type { AnchoredReactionSurface } from "./anchoredReactionSurface.svelte.ts";
  import type { SurfaceReactionRow } from "./anchoredReactionSurfaceFixtures.ts";
  import type { SelectionAnchorTarget } from "./types.ts";
  import { rangeFromAnchor } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { useAnchoredReactionSurface } from "./anchoredReactionSurface.svelte.ts";
  import {
    SURFACE_KEY_PREFIX,
    SURFACE_TEXT,
    SURFACE_VIEWER,
    surfaceActor,
  } from "./anchoredReactionSurfaceFixtures.ts";
  import TextReactionDrawer from "./TextReactionDrawer.svelte";
  import TextReactionMarkers from "./TextReactionMarkers.svelte";
  import TextReactionPopover from "./TextReactionPopover.svelte";
  import { groupTextReactions } from "./textReactionGroups.ts";

  interface Props {
    reactions?: readonly SurfaceReactionRow[];
    viewerKey?: string;
    open?: boolean;
    target?: SelectionAnchorTarget | null;
    react?: (emoji: string, anchor: TextAnchor) => void;
    unreact?: (emoji: string, anchor: TextAnchor) => void;
    onsurface?: (surface: AnchoredReactionSurface) => void;
  }

  const {
    reactions = [],
    viewerKey = SURFACE_VIEWER,
    open = false,
    target = null,
    react,
    unreact,
    onsurface,
  }: Props = $props();

  setIsPhoneContext();

  const groups = $derived(
    groupTextReactions({
      reactions,
      actorOf: surfaceActor,
      viewerKey,
      keyPrefix: SURFACE_KEY_PREFIX,
    }),
  );
  const surface = useAnchoredReactionSurface(() => ({
    id: "segment-4",
    groups,
    viewerKey,
    react,
    unreact,
    target,
    presentation: "guest",
  }));

  untrack(() => onsurface?.(surface));

  const firstGroup = $derived(surface.groups[0]);

  $effect(() => {
    const { container } = surface;
    const anchor = firstGroup?.anchor;
    if (!open || container === null || anchor === undefined) return;

    const frame = requestAnimationFrame(() => {
      const rect = rangeFromAnchor({ container, anchor })?.getClientRects()[0];
      if (rect === undefined) return;

      const point = { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
      container.dispatchEvent(new MouseEvent("click", { ...point, bubbles: true }));
    });

    return () => cancelAnimationFrame(frame);
  });
</script>

<div class="min-h-80 w-full max-w-xl bg-background px-4 pb-6 pt-28 text-foreground">
  <div class="relative">
    <div {@attach surface.attachment} data-anchor-kind="callSegment" data-anchor-id="4">
      <p class="text-base leading-relaxed">{SURFACE_TEXT}</p>
    </div>
    <TextReactionMarkers anchors={surface} />
  </div>
  <p class="mt-3 text-xs text-muted-foreground" data-testid="anchored-surface-orphaned-count">
    {surface.orphanedKeys.size}
  </p>
</div>

<TextReactionPopover anchors={surface} />
<TextReactionDrawer anchors={surface} />
