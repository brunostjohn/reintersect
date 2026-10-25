<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import { m } from "@reintersect/copy/messages";
  import { Drawer, mergeProps, Popover, useIsPhone } from "@reintersect/ui";
  import { createAttachmentKey } from "svelte/attachments";
  import { MEMBER_CARD_SURFACE_CLASS } from "$lib/components/identity/memberCard";
  import { PERSON_CARD_CLOSE_DELAY_MS, PERSON_CARD_OPEN_DELAY_MS } from "./personCardStyles";

  type Side = "top" | "right" | "bottom" | "left";

  interface Props {
    name: string;
    open?: boolean;
    held?: boolean;
    anchor?: HTMLElement | null;
    side?: Side;
    align?: "start" | "center" | "end";
    phone?: boolean;
    trigger?: Snippet<[Record<string, unknown>]>;
    intent?: Attachment<HTMLElement>;
    body: Snippet<[{ framed: boolean }]>;
  }

  let {
    name,
    open = $bindable(false),
    held = false,
    anchor = null,
    side = "bottom",
    align = "start",
    phone = true,
    trigger,
    intent,
    body,
  }: Props = $props();

  const isPhone = useIsPhone();
  const intentKey = createAttachmentKey();

  const label = $derived(m.people_card_label({ name }));
  const intentProps = $derived(intent === undefined ? {} : { [intentKey]: intent });

  const setOpen = (next: boolean) => {
    if (!next && held) return;

    open = next;
  };

  const returnToAnchor = (event: Event) => {
    if (trigger !== undefined || anchor === null) return;

    event.preventDefault();
    anchor.focus();
  };
</script>

{#if phone && isPhone.current}
  <Drawer.Root bind:open={() => open, setOpen}>
    {#if trigger}
      <Drawer.Trigger>
        {#snippet child({ props })}
          {@render trigger(mergeProps(props, intentProps))}
        {/snippet}
      </Drawer.Trigger>
    {/if}
    <Drawer.Content class="max-h-[85dvh]">
      <Drawer.Title class="sr-only">{label}</Drawer.Title>
      <div class="min-h-0 overflow-y-auto px-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {@render body({ framed: false })}
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open={() => open, setOpen}>
    {#if trigger}
      <Popover.Trigger
        openOnHover
        openDelay={PERSON_CARD_OPEN_DELAY_MS}
        closeDelay={PERSON_CARD_CLOSE_DELAY_MS}
      >
        {#snippet child({ props })}
          {@render trigger(mergeProps(props, intentProps))}
        {/snippet}
      </Popover.Trigger>
    {/if}
    <Popover.Content
      customAnchor={anchor}
      class={MEMBER_CARD_SURFACE_CLASS}
      {side}
      {align}
      sideOffset={6}
      collisionPadding={8}
      role="dialog"
      aria-label={label}
      onCloseAutoFocus={returnToAnchor}
    >
      {@render body({ framed: true })}
    </Popover.Content>
  </Popover.Root>
{/if}
