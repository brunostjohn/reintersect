<script lang="ts">
  import type { ExternalReferenceProps } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn, Drawer, mergeProps, Popover, useIsPhone } from "@reintersect/ui";
  import { onDestroy } from "svelte";
  import { on } from "svelte/events";
  import { useExternalReferenceAdapter } from "./adapter";
  import ChipContent from "./ChipContent.svelte";
  import Preview from "./Preview.svelte";
  import { referencePresentation } from "./presentation";
  import { useConnectorReference } from "./useConnectorReference.svelte.ts";
  import { EXTERNAL_REFERENCE_CHIP_CLASS } from "./visual";

  const {
    provider,
    identifier,
    url,
    title,
    label,
    editable = false,
    class: className,
  }: ExternalReferenceProps = $props();

  const adapter = useExternalReferenceAdapter();
  const isPhone = useIsPhone();

  let open = $state(false);
  const reference = useConnectorReference(() => ({ provider, identifier, url, title }), {
    preview: () => open,
  });
  const presentation = $derived(referencePresentation({ provider, identifier, url, title }));
  const accessibleLabel = $derived(
    [identifier, label ?? reference.recordTitle ?? title].filter(Boolean).join(", "),
  );
  let triggerElement = $state<HTMLElement | null>(null);
  let cardElement = $state<HTMLDivElement | null>(null);
  let hoverTimer = $state<ReturnType<typeof setTimeout>>();

  const containsFocus = (target: EventTarget | null) =>
    target instanceof Node && (triggerElement?.contains(target) || cardElement?.contains(target));

  const cancelHover = () => clearTimeout(hoverTimer);

  onDestroy(cancelHover);

  const setOpen = (next: boolean) => {
    cancelHover();
    open = next;
  };

  $effect(() => {
    if (!open || isPhone.current) return;

    return on(document, "pointerover", (event) => {
      if (event.pointerType === "touch" || !(event.target instanceof Element)) return;

      const nextTrigger = event.target.closest(
        '[data-type="externalReference"], [data-type="mention"]',
      );

      if (nextTrigger && nextTrigger !== triggerElement && !cardElement?.contains(nextTrigger)) {
        setOpen(false);
      }
    });
  });

  const pointerEnter = (event: PointerEvent) => {
    if (isPhone.current || event.pointerType === "touch") return;

    cancelHover();
    if (!open) hoverTimer = setTimeout(() => setOpen(true), 700);
  };

  const pointerLeave = (event: PointerEvent) => {
    if (isPhone.current || event.pointerType === "touch") return;

    cancelHover();
    if (!containsFocus(event.relatedTarget)) {
      hoverTimer = setTimeout(() => {
        if (!containsFocus(document.activeElement)) setOpen(false);
      }, 120);
    }
  };

  const focusPreview = () => {
    if (!isPhone.current) setOpen(true);
  };

  const blurPreview = (event: FocusEvent) => {
    if (!(isPhone.current || containsFocus(event.relatedTarget))) setOpen(false);
  };

  const activate = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      if (editable) window.open(url, "_blank", "noopener,noreferrer");
      return;
    }

    if (editable || isPhone.current) {
      event.preventDefault();
      setOpen(true);
    }
  };

  const activateAuxiliary = (event: MouseEvent) => {
    if (editable && event.button === 1) {
      event.preventDefault();
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  const navigatePreview = (event: KeyboardEvent) => {
    if (isPhone.current || !open) return;

    if (event.key === "Escape") {
      triggerElement?.focus();
      setOpen(false);
      event.preventDefault();
      return;
    }
    if (event.key !== "Tab") return;

    const controls = cardElement?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])");
    const first = controls?.[0];
    const last = controls?.[controls.length - 1];

    if (!event.shiftKey && event.target === triggerElement && first) {
      first.focus();
      event.preventDefault();
    } else if (event.shiftKey && event.target === first) {
      triggerElement?.focus();
      event.preventDefault();
    } else if (!event.shiftKey && event.target === last) {
      triggerElement?.focus();
      setOpen(false);
    }
  };
</script>

{#snippet details()}
  {#if open}
    {#if reference.target}
      <Preview {reference} {adapter} fallbackTitle={label ?? title ?? identifier} />
    {:else}
      <div class="space-y-2 p-4 text-sm">
        <p>
          {m.editor_references_details_unavailable_here({ provider: presentation.providerName })}
        </p>
        <a href={url} target="_blank" rel="noopener noreferrer" class="text-xs underline"
          >{m.common_actions_open_in_provider({ provider: presentation.providerName })}</a
        >
      </div>
    {/if}
  {/if}
{/snippet}

{#if isPhone.current}
  <Drawer.Root bind:open={() => open, setOpen} fixed repositionInputs={false}>
    <Drawer.Trigger>
      {#snippet child(trigger)}
        {@render chip(trigger.props)}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content class="max-h-[85dvh] pt-2">
      <Drawer.Title class="sr-only"
        >{m.editor_references_details_label({
          label: accessibleLabel,
          typeLabel: presentation.typeLabel,
        })}</Drawer.Title
      >
      <div class="min-h-0 overflow-y-auto overscroll-contain pb-6">
        {@render details()}
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open={() => open, setOpen}>
    <Popover.Trigger>
      {#snippet child(trigger)}
        {@render chip({ ...trigger.props, onclick: undefined, onkeydown: undefined })}
      {/snippet}
    </Popover.Trigger>
    <Popover.Content
      bind:ref={cardElement}
      class="relative before:absolute before:inset-x-0 before:h-2 data-[side=bottom]:before:-top-2 data-[side=top]:before:-bottom-2 w-[440px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      align="start"
      sideOffset={6}
      role="dialog"
      aria-label={m.editor_references_details_label({
        label: accessibleLabel,
        typeLabel: presentation.typeLabel,
      })}
      trapFocus={false}
      onOpenAutoFocus={(event) => event.preventDefault()}
      onCloseAutoFocus={(event) => event.preventDefault()}
      onpointerenter={pointerEnter}
      onpointerleave={pointerLeave}
      onfocusin={focusPreview}
      onfocusout={blurPreview}
      onkeydown={navigatePreview}
    >
      {@render details()}
    </Popover.Content>
  </Popover.Root>
{/if}

{#snippet chip(rawTriggerProps: Record<string, unknown>)}
  {@const { role: _role, "aria-haspopup": _hasPopup, "aria-expanded": _expanded, onfocus: _focus, onblur: _blur, ...triggerProps } = rawTriggerProps}
  <!-- biome-ignore lint/a11y/useAriaPropsSupportedByRole: The dynamic element is a native button or anchor. -->
  <svelte:element
    this={editable ? "button" : "a"}
    bind:this={triggerElement}
    {...mergeProps(triggerProps, { onclick: activate, onauxclick: activateAuxiliary, onfocus: focusPreview, onblur: blurPreview, onkeydown: navigatePreview, onpointerenter: pointerEnter, onpointerleave: pointerLeave })}
    data-type="externalReference"
    data-provider={provider}
    data-identifier={identifier}
    data-url={url}
    data-title={title ?? undefined}
    type={editable ? "button" : undefined}
    href={editable ? undefined : url}
    target={editable ? undefined : "_blank"}
    rel={editable ? undefined : "noopener noreferrer"}
    draggable="false"
    class={cn(EXTERNAL_REFERENCE_CHIP_CLASS, className)}
    aria-label={m.editor_references_chip_label({
      provider: presentation.providerName,
      typeLabel: presentation.typeLabel,
      label: accessibleLabel,
    })}
    aria-haspopup="dialog"
    aria-expanded={open}
    aria-busy={reference.fetching ? "true" : undefined}
  >
    <ChipContent {provider} {identifier} {url} {title} {label} {reference} />
  </svelte:element>
{/snippet}
