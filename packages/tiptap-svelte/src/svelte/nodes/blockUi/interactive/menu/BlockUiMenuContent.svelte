<script lang="ts">
  import type { MenuItemAttr } from "@reintersect/tiptap/isomorphic/blockUi";
  import type { ActionFeedbackStore } from "@reintersect/ui/useActionFeedback";
  import type { DispatchFeedback } from "#svelte/nodes/blockUi/interactive/feedback/feedback.svelte.ts";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import { m } from "@reintersect/copy/messages";
  import { copyTextToClipboard } from "@reintersect/ui/clipboard";
  import * as Dropdown from "@reintersect/ui/components/DropdownMenu";
  import { COMPACT_MENU_DESTRUCTIVE_ITEM_CLASS } from "@reintersect/ui/menuAppearance";
  import { cn } from "@reintersect/ui/utils";
  import { useIntegrationBlock } from "#svelte/nodes/blockUi/context/index.ts";
  import ConfirmDialog from "#svelte/nodes/blockUi/interactive/button/ConfirmDialog.svelte";
  import CopyStatus from "#svelte/nodes/blockUi/interactive/feedback/CopyStatus.svelte";
  import BlockUiIcon from "#svelte/nodes/blockUi/interactive/icon/BlockUiIcon.svelte";
  import { STATIC_MODE } from "#svelte/nodes/blockUi/interactive/visual.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { MountWhileOpen } from "#svelte/nodes/blockUi/primitives/mountWhileOpen.svelte.ts";

  type ActionItem = Extract<MenuItemAttr, { itemType: "action" }>;

  interface Props {
    items: ReadonlyArray<MenuItemAttr | undefined>;
    feedback: DispatchFeedback;
    copied: ActionFeedbackStore;
    open: boolean;
    busy: boolean;
    onRun: () => () => void;
    onCopy?: () => void;
    anchor?: HTMLElement;
    align?: "start" | "end";
  }

  const {
    items,
    feedback,
    copied,
    open,
    busy,
    onRun,
    onCopy,
    anchor,
    align = "start",
  }: Props = $props();

  const session = useIntegrationBlock();

  const confirming = new MountWhileOpen();
  let pending = $state<ActionItem>();

  const mode = $derived(session?.mode ?? STATIC_MODE);
  const reason = $derived(mode.kind === "cannot-act" ? mode.reason : undefined);

  const run = async (item: ActionItem) => {
    if (!session || busy) return;

    const done = onRun();

    feedback.clear();
    const outcome = await session.dispatch(item.action.ref);
    done();
    feedback.report(outcome);
  };

  const choose = async (item: ActionItem) => {
    if (item.confirm) {
      pending = item;
      confirming.open = true;
      return;
    }
    await run(item);
  };

  const confirmPending = async () => {
    if (pending) await run(pending);
  };

  const returnFocus = (event: Event) => {
    const focused = document.activeElement;
    const stray =
      focused === null || focused === document.body || focused.closest("[role=menu]") !== null;

    event.preventDefault();
    if (stray && anchor?.isConnected) anchor.focus();
  };

  const copy = (text: string) => {
    onCopy?.();

    return copied.run(() => copyTextToClipboard(text)).catch(() => undefined);
  };
</script>

{#snippet label(item: MenuItemAttr, note?: string)}
  {#if item.icon}
    <BlockUiIcon name={item.icon} class="mr-2" />
  {/if}
  <span class="flex min-w-0 flex-1 flex-col">
    <BlockUiLabel labelRole="action" text={item.label} />
    {#if note}
      <span class="whitespace-normal break-words text-[11px] leading-[1.35] text-tone-neutral"
        >{note}</span
      >
    {/if}
  </span>
{/snippet}

{#if open}
  <Dropdown.Content
    {align}
    customAnchor={anchor}
    onCloseAutoFocus={anchor === undefined ? undefined : returnFocus}
    class="min-w-44 max-w-72"
  >
    {#each items as item, index (index)}
      {#if item === undefined}
        <Dropdown.Separator />
      {:else if item.itemType === "link"}
        <Dropdown.Item>
          {#snippet child({ props })}
            <a {...props} href={item.href} target="_blank" rel="noopener noreferrer">
              {@render label(item)}
              <ExternalLink class="ml-2 text-tone-neutral" aria-hidden="true" />
              <span class="sr-only">{m.common_a11y_opens_in_new_tab()}</span>
            </a>
          {/snippet}
        </Dropdown.Item>
      {:else if item.itemType === "copy"}
        <Dropdown.Item onSelect={() => void copy(item.copy)}>{@render label(item)}</Dropdown.Item>
      {:else}
        <Dropdown.Item
          disabled={reason !== undefined}
          class={cn(item.intent === "destructive" && COMPACT_MENU_DESTRUCTIVE_ITEM_CLASS)}
          data-intent={item.intent}
          onSelect={() => void choose(item)}
        >
          {@render label(item, reason)}
        </Dropdown.Item>
      {/if}
    {/each}
  </Dropdown.Content>
{/if}
<CopyStatus status={copied.status} />
{#if pending?.confirm && confirming.mounted}
  <ConfirmDialog
    spec={pending.confirm}
    label={pending.label}
    destructive={pending.intent === "destructive"}
    bind:open={confirming.open}
    onSettled={confirming.settled}
    onConfirm={confirmPending}
  />
{/if}
