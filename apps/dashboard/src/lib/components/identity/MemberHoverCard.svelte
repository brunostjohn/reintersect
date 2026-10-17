<script module lang="ts">
  export const MEMBER_NAME_LINK_CLASS =
    "decoration-muted-foreground/50 underline-offset-2 hover:underline focus-visible:underline focus-visible:decoration-ring focus-visible:decoration-2 focus-visible:ring-0";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { personPath } from "@reintersect/effect/schema";
  import { cn } from "@reintersect/ui/utils";
  import MemberCardPrefetch from "$lib/prefetches/MemberCardPrefetch.svelte";
  import PersonPrefetches from "$lib/prefetches/PersonPrefetches.svelte";
  import MemberHoverCardLayer from "./MemberHoverCardLayer.svelte";
  import { MemberHoverCardState } from "./memberHoverCardState.svelte";

  interface Props {
    memberId: string | null;
    live?: boolean;
    decorative?: boolean;
    prefetchDm?: boolean;
    class?: string;
    children: Snippet;
  }

  const {
    memberId,
    live = true,
    decorative = false,
    prefetchDm = false,
    class: className,
    children,
  }: Props = $props();

  let card = $state.raw<MemberHoverCardState | null>(null);

  $effect(() => () => card?.dispose());

  const arm = (anchor: EventTarget | null) => {
    if (!(anchor instanceof HTMLElement)) return card;
    if (card === null) card = new MemberHoverCardState(anchor);
    else if (card.hover.anchor !== anchor) card.hover.anchor = anchor;

    return card;
  };

  const onpointerenter = (event: PointerEvent) => arm(event.currentTarget)?.pointerEnter(event);
  const onpointermove = (event: PointerEvent) => card?.pointerMove(event);
  const onpointerleave = (event: PointerEvent) => card?.pointerLeave(event);
  const onpointerdown = (event: PointerEvent) => arm(event.currentTarget)?.pointerDown(event);
  const onpointerup = (event: PointerEvent) => card?.pointerUp(event);
  const onpointercancel = (event: PointerEvent) => card?.pointerCancel(event);
  const onfocus = (event: FocusEvent) => arm(event.currentTarget)?.focus(event);
  const onblur = (event: FocusEvent) => card?.blur(event);
  const onclick = () => card?.hover.dismiss();
</script>

{#if memberId}
  <a
    href={personPath({ personId: memberId })}
    class={cn(
      "rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
      className,
    )}
    aria-hidden={decorative ? "true" : undefined}
    tabindex={decorative ? -1 : undefined}
    data-member-hover-card={memberId}
    {onpointerenter}
    {onpointermove}
    {onpointerleave}
    {onpointerdown}
    {onpointerup}
    {onpointercancel}
    {onfocus}
    {onblur}
    {onclick}
  >
    {@render children()}
  </a>

  {#if live && card?.prefetching}
    <MemberCardPrefetch {memberId} />
    {#if prefetchDm}
      <PersonPrefetches id={memberId} />
    {/if}
  {/if}

  {#if card?.hover.mounted}
    <MemberHoverCardLayer {memberId} hover={card.hover} />
  {/if}
{:else}
  {@render children()}
{/if}
