<script lang="ts">
  import type { LabelRole } from "@reintersect/tiptap/isomorphic/blockUiView";
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { RevealState } from "./labelReveal.ts";
  import type { ElementBox } from "./sizeObserver.ts";
  import { m } from "@reintersect/copy/messages";
  import { labelPolicy } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import { untrack } from "svelte";
  import { useBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import { isControlLabelRole, useLabelControl } from "./labelControl.ts";
  import {
    measuredReveal,
    revealPlan,
    revealToggleOf,
    SETTLED_REVEAL_CLASS,
  } from "./labelReveal.ts";
  import RevealTooltip from "./RevealTooltip.svelte";
  import { boxOf, observeSize, sameBox } from "./sizeObserver.ts";
  import { BLOCK_UI_FOCUS_RING_CLASS } from "./visual.ts";

  interface Props {
    labelRole: LabelRole;
    text?: string;
    estimateText?: string;
    maxLines?: 1 | 2 | 3;
    as?: "span" | "p" | "div";
    id?: string;
    class?: string;
    children?: Snippet;
  }

  const {
    labelRole,
    text,
    estimateText,
    maxLines,
    as = "span",
    id,
    class: className,
    children,
  }: Props = $props();

  const control = useLabelControl();
  const live = useBlockUiLive();
  const uid = $props.id();

  let clamped = $state(false);
  let expanded = $state(false);
  let measuredText = $state("");
  let settled = $state<RevealState>();
  let measuredBox = $state.raw<ElementBox>();

  const policy = $derived(labelPolicy({ role: labelRole, maxLines }));
  const clamps = $derived(Number.isFinite(policy.lines) && control?.unclamped !== true);
  const labelId = $derived(id ?? `${uid}-label`);
  const ownsReveal = $derived(control === undefined && !isControlLabelRole(labelRole));
  const tooltip = $derived(policy.reveal === "tooltip" && clamped && ownsReveal && live.current);
  const reportsClamp = $derived(
    ownsReveal ? policy.reveal === "tooltip" : control?.onClamp !== undefined,
  );

  const plan = $derived(
    policy.reveal === "showMore"
      ? revealPlan({ text: text ?? estimateText, role: labelRole, lines: policy.lines })
      : undefined,
  );
  const reveal = $derived(expanded ? "show" : settled);
  const toggleRendered = $derived(
    reveal === undefined ? plan?.rendered === true : reveal !== "none",
  );
  const toggleClass = $derived(
    reveal === undefined ? (plan?.classes ?? "hidden") : SETTLED_REVEAL_CLASS[reveal],
  );

  const read = (element: HTMLElement) => {
    if (expanded) return;

    clamped = element.scrollHeight - element.clientHeight > 1;
    measuredText = element.textContent?.trim() ?? "";
    measuredBox = boxOf(element);
    control?.onClamp?.(clamped);

    if (plan !== undefined) {
      settled = measuredReveal({ clamped, plan, toggle: revealToggleOf(element) });
    }
  };

  const measure: Attachment<HTMLElement> = (element) => {
    const showMore = clamps && policy.reveal === "showMore";
    const watching = clamps && live.current && (showMore || reportsClamp);

    void text;
    if (!(showMore || watching)) return;

    untrack(() => read(element));
    if (!watching) return;

    return observeSize(element, () => {
      if (!sameBox(measuredBox, boxOf(element))) read(element);
    });
  };
</script>

{#snippet body(props: Record<string | symbol, unknown>)}
  <svelte:element
    this={as}
    {...props}
    dir="auto"
    class={cn(
      "min-w-0 break-words",
      clamps && !expanded
        ? "overflow-hidden [-webkit-box-orient:vertical] [-webkit-line-clamp:var(--block-ui-lines)] [display:-webkit-box]"
        : "block",
      tooltip && [
        "[-webkit-touch-callout:none] [@media(pointer:coarse)]:select-none",
        BLOCK_UI_FOCUS_RING_CLASS,
      ],
      className,
    )}
    style:--block-ui-lines={clamps ? policy.lines : undefined}
    data-block-label={labelRole}
    data-clamped={clamped ? "" : undefined}
    {@attach measure}
  >
    {#if children}
      {@render children()}
    {:else}
      {text}
    {/if}
  </svelte:element>
{/snippet}

{#if policy.reveal === "showMore"}
  <div class="flex min-w-0 flex-col">
    {@render body({ id: labelId })}
    {#if toggleRendered}
      <button
        type="button"
        class={cn(
          "-mx-1 min-h-6 items-center self-start rounded-md px-1 py-0.5 text-[13px] font-medium leading-5 text-tone-info underline-offset-2 hover:underline",
          BLOCK_UI_FOCUS_RING_CLASS,
          toggleClass,
        )}
        aria-expanded={expanded}
        aria-controls={labelId}
        inert={reveal === "reserve"}
        data-block-show-more={reveal ?? "planned"}
        onclick={() => {
          expanded = !expanded;
        }}
      >
        {expanded ? m.integration_blocks_frame_show_less() : m.integration_blocks_frame_show_more()}
      </button>
    {/if}
  </div>
{:else if tooltip}
  <RevealTooltip text={text ?? measuredText} id={labelId} trigger={body} />
{:else}
  {@render body({ id: labelId })}
{/if}
