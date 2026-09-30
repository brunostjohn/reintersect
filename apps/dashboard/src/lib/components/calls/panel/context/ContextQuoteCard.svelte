<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { ContextQuoteSource } from "./types";
  import { ReferenceChip } from "@reintersect/tiptap-svelte";
  import { Drawer, HoverCard, useIsPhone } from "@reintersect/ui";
  import { watch } from "runed";
  import { createAttachmentKey } from "svelte/attachments";
  import { analytics } from "$lib/analytics";
  import { quoteSourceLink } from "$lib/components/calls/echo/echoSource";
  import { longPress } from "$lib/components/calls/panel/longPress";
  import MemorySourceMeta from "$lib/memory/MemorySourceMeta.svelte";

  interface Props {
    quote: string | null;
    href: string | null;
    label: string;
    source?: ContextQuoteSource;
    side?: "top" | "bottom";
    onopen: () => void;
    onopenchange?: (open: boolean) => void;
    trigger: Snippet<[Record<string, unknown>]>;
  }

  const {
    quote,
    href,
    label,
    source,
    side = "bottom",
    onopen,
    onopenchange,
    trigger,
  }: Props = $props();

  const OPEN_REFERENCE_CARD = '[data-type="externalReference"][aria-expanded="true"]';

  const isPhone = useIsPhone();

  let open = $state(false);
  let pressed = $state(false);
  let figure = $state<HTMLElement | null>(null);

  const link = $derived(href === null ? null : quoteSourceLink({ href, source }));

  watch(
    () => open,
    (value) => onopenchange?.(value),
    { lazy: true },
  );

  const referenceCardOpen = () => figure?.querySelector(OPEN_REFERENCE_CARD) != null;

  const setHoverOpen = (next: boolean) => {
    if (next || !referenceCardOpen()) open = next;
  };

  const closeAfterReferenceCard: Attachment<HTMLElement> = (node) => {
    const observer = new MutationObserver(() => {
      if (!(referenceCardOpen() || node.matches(":hover"))) open = false;
    });

    observer.observe(node, { subtree: true, attributeFilter: ["aria-expanded"] });

    return () => observer.disconnect();
  };

  const openUnlessPreviewing = (event: MouseEvent) => {
    if (!event.defaultPrevented) onopen();
  };

  const previewOpened = () =>
    analytics.capture("reference_preview_opened", { provider: "reintersect", opened_from: "chip" });

  const openFromPress = () => {
    pressed = true;
    open = true;
  };

  const phoneTriggerProps = {
    [createAttachmentKey()]: longPress(openFromPress),
    class: "[-webkit-touch-callout:none]",
    oncontextmenu: (event: MouseEvent) => event.preventDefault(),
    onclick: (event: MouseEvent) => {
      if (!pressed) return;

      pressed = false;
      event.preventDefault();
    },
  };

  const asLinkTrigger = (triggerProps: Record<string, unknown>) => ({
    ...triggerProps,
    role: undefined,
    "aria-haspopup": undefined,
    "aria-expanded": undefined,
    "aria-controls": undefined,
  });
</script>

{#snippet card(text: string)}
  <figure
    bind:this={figure}
    {@attach isPhone.current ? undefined : closeAfterReferenceCard}
    class="flex flex-col gap-2.5 p-3"
  >
    <blockquote
      class="border-l-2 border-border pl-2.5 text-[13px] leading-[1.45] text-foreground/90 [text-wrap:pretty]"
    >
      {text}
    </blockquote>

    {#if href && link}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
      <!-- biome-ignore lint/a11y/useKeyWithClickEvents: the link inside is the keyboard path; the caption only observes its click -->
      <figcaption class="flex min-w-0" onclick={openUnlessPreviewing}>
        {#if link._tag === "reference"}
          <ReferenceChip attrs={link.attrs} size="compact" onOpen={previewOpened} />
        {:else}
          <MemorySourceMeta kind={link.source.kind} label={link.source.label} {href} />
        {/if}
      </figcaption>
    {/if}
  </figure>
{/snippet}

{#if quote === null}
  {@render trigger({})}
{:else if isPhone.current}
  {@render trigger(phoneTriggerProps)}

  <Drawer.Root bind:open>
    <Drawer.Content class="max-h-[85dvh]">
      <Drawer.Title class="sr-only">{label}</Drawer.Title>
      <div class="min-h-0 overflow-y-auto px-2 pb-6 pt-2">{@render card(quote)}</div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <HoverCard.Root bind:open={() => open, setHoverOpen} openDelay={700} closeDelay={120}>
    <HoverCard.Trigger>
      {#snippet child({ props })}
        {@render trigger(asLinkTrigger(props))}
      {/snippet}
    </HoverCard.Trigger>

    <HoverCard.Content
      class="w-[296px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      align="start"
      {side}
      sideOffset={6}
      role="dialog"
      aria-label={label}
    >
      {@render card(quote)}
    </HoverCard.Content>
  </HoverCard.Root>
{/if}
