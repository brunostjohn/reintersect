<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { ReferenceEditAction, ReferenceFallback } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { useIsPhone } from "@reintersect/ui/isMobile";
  import { usePrefetchIntent } from "@reintersect/ui/usePrefetchIntent";
  import { cn, mergeProps } from "@reintersect/ui/utils";
  import { untrack } from "svelte";
  import InlineLinkContextMenu from "#svelte/nodes/InlineLinkContextMenu.svelte";
  import { useExternalReferenceAdapter } from "./adapter";
  import Preview from "./Preview.svelte";
  import { referencePresentation } from "./presentation";
  import ReferenceChipContent from "./ReferenceChipContent.svelte";
  import ReferenceEditActions from "./ReferenceEditActions.svelte";
  import ReferenceHoverCard from "./ReferenceHoverCard.svelte";
  import ReintersectReferencePrefetch from "./ReintersectReferencePrefetch.svelte";
  import { useConnectorReference } from "./useConnectorReference.svelte.ts";
  import { useReferenceHover } from "./useReferenceHover.svelte.ts";
  import { REFERENCE_CHIP_CLASS, REFERENCE_CHIP_COMPACT_CLASS } from "./visual";

  interface Props {
    attrs: ExternalReferenceAttrs;
    label?: string;
    editable?: boolean;
    size?: "inline" | "compact";
    fallback?: ReferenceFallback;
    class?: string;
    onAction?: (action: ReferenceEditAction) => void;
    onOpen?: () => void;
  }

  const {
    attrs,
    label,
    editable = false,
    size = "inline",
    fallback,
    class: className,
    onAction,
    onOpen,
  }: Props = $props();

  const adapter = useExternalReferenceAdapter();
  const hover = useReferenceHover();
  const intent = usePrefetchIntent();
  const isPhone = useIsPhone();
  const reference = useConnectorReference(() => attrs, {
    preview: () => hover.open,
    fallback: () => fallback,
  });

  let menuOpen = $state(false);

  const presentation = $derived(referencePresentation(attrs));
  const accessibleLabel = $derived(
    attrs.provider === "reintersect" && attrs.identifier.startsWith("message:")
      ? presentation.typeLabel
      : [attrs.identifier, label ?? reference.recordTitle ?? attrs.title]
          .filter(Boolean)
          .join(", "),
  );
  const previewReady = $derived(hover.open && reference.status === "ready");

  $effect(() => {
    if (previewReady) untrack(() => onOpen?.());
  });

  const openInNewTab = () => window.open(attrs.url, "_blank", "noopener,noreferrer");

  const activate = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      if (editable) openInNewTab();
      return;
    }

    if (editable || isPhone.current) {
      event.preventDefault();
      hover.setOpen(true);
    }
  };

  const activateAuxiliary = (event: MouseEvent) => {
    if (editable && event.button === 1) {
      event.preventDefault();
      openInNewTab();
    }
  };

  const act = (action: ReferenceEditAction) => {
    hover.setOpen(false);
    onAction?.(action);
  };
</script>

{#if (intent.active || hover.open) && reference.target?.provider === "reintersect"}
  <ReintersectReferencePrefetch details={reference.target} />
{/if}

<ReferenceHoverCard
  {hover}
  label={m.editor_references_details_label({
    label: accessibleLabel,
    typeLabel: presentation.typeLabel,
  })}
  phoneDrawer
  trigger={chip}
>
  {#if reference.target}
    <Preview {reference} {adapter} fallbackTitle={label ?? attrs.title ?? attrs.identifier} />
  {:else}
    <div class="space-y-2 p-4 text-sm">
      <p>
        {m.editor_references_details_unavailable_here({ provider: presentation.providerName })}
      </p>
      <a href={attrs.url} target="_blank" rel="noopener noreferrer" class="text-xs underline"
        >{m.common_actions_open_in_provider({ provider: presentation.providerName })}</a
      >
    </div>
  {/if}
  {#if editable && onAction}
    <ReferenceEditActions onAction={act} />
  {/if}
</ReferenceHoverCard>

{#snippet chip(rawTriggerProps: Record<string, unknown>)}
  {@const { role: _role, "aria-haspopup": _hasPopup, "aria-expanded": _expanded, onfocus: _focus, onblur: _blur, ...triggerProps } = rawTriggerProps}
  <InlineLinkContextMenu
    href={attrs.url}
    disabled={isPhone.current}
    onOpenChange={(open) => { menuOpen = open; if (open) hover.setOpen(false); }}
  >
    {#snippet children(menuProps, menu)}
      <!-- biome-ignore lint/a11y/useAriaPropsSupportedByRole: The dynamic element is a native button or anchor. -->
      <svelte:element
        {@attach intent.attach}
        this={editable ? "button" : "a"}
        bind:this={hover.trigger}
        {...mergeProps(triggerProps, menuProps, { onclick: activate, onauxclick: activateAuxiliary, onfocus: () => { if (!menuOpen) hover.focus(); }, onblur: hover.blur, onkeydown: hover.keydown, onpointerenter: (event: PointerEvent) => { if (!menuOpen) hover.pointerEnter(event); }, onpointerleave: hover.pointerLeave })}
        data-type="externalReference"
        data-provider={attrs.provider}
        data-identifier={attrs.identifier}
        data-url={attrs.url}
        data-title={attrs.title ?? undefined}
        type={editable ? "button" : undefined}
        href={editable ? undefined : attrs.url}
        target={editable ? undefined : "_blank"}
        rel={editable ? undefined : "noopener noreferrer"}
        draggable="false"
        class={cn(size === "compact" ? REFERENCE_CHIP_COMPACT_CLASS : REFERENCE_CHIP_CLASS, className)}
        aria-label={m.editor_references_chip_label({
      provider: presentation.providerName,
      typeLabel: presentation.typeLabel,
      label: accessibleLabel,
    })}
        aria-haspopup="dialog"
        aria-expanded={hover.open}
        aria-busy={reference.fetching ? "true" : undefined}
      >
        <ReferenceChipContent {...attrs} {label} {reference} {size} />{@render menu()}
      </svelte:element>
    {/snippet}
  </InlineLinkContextMenu>
{/snippet}
