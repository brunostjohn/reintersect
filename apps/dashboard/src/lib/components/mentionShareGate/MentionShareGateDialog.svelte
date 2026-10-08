<script lang="ts">
  import type { GatedConversation } from "./types";
  import Bot from "@lucide/svelte/icons/bot";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import { m } from "@reintersect/copy/messages";
  import { Button, ResponsiveDialog } from "@reintersect/ui";
  import ShareGateRecipients from "./ShareGateRecipients.svelte";

  interface Props {
    open: boolean;
    canShare: boolean;
    conversations: ReadonlyArray<GatedConversation>;
    failed: boolean;
    sharing: boolean;
    onCancel: () => void;
    onShare: () => void;
    onSkip: () => void;
  }

  const { open, canShare, conversations, failed, sharing, onCancel, onShare, onSkip }: Props =
    $props();

  let heading = $state<HTMLSpanElement | null>(null);

  const count = $derived(conversations.length);
  const headline = $derived(m.sidebar_chrome_share_gate_headline({ count }));
  const addsCircleAccess = $derived(
    conversations.some(({ missingCircles }) => missingCircles.length > 0),
  );
  const lockedOut = $derived(conversations.filter(({ canShare: allowed }) => !allowed).length);
</script>

<ResponsiveDialog.Root
  bind:open={() => open, (value) => (value ? undefined : onCancel())}
  drawerRepositionInputs={false}
>
  <ResponsiveDialog.Content
    dialogOnOpenAutoFocus={(event) => {
      event.preventDefault();
      heading?.focus();
    }}
    class="flex max-h-[85dvh] flex-col gap-0 overflow-clip p-0 sm:max-w-[32rem] sm:rounded-xl"
    drawerClass="max-h-[88dvh]"
  >
    <ResponsiveDialog.Header class="shrink-0 space-y-1.5 p-5 pb-4 text-left" dialogClass="pr-12">
      <ResponsiveDialog.Title class="text-base">
        <span bind:this={heading} tabindex="-1" class="outline-none">{headline}</span>
      </ResponsiveDialog.Title>
      <ResponsiveDialog.Description class="text-sm">
        {m.sidebar_chrome_share_gate_description()}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>

    <div class="min-h-0 flex-1 overflow-y-auto px-5 pb-1">
      <ul class="flex flex-col gap-1.5">
        {#each conversations as conversation (conversation.id)}
          <li
            class="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 gap-y-3 rounded-lg border border-border/70 bg-muted/40 p-3"
          >
            <span
              class="flex size-7 shrink-0 items-center justify-center rounded-md bg-brand-500/15 text-brand-700 dark:text-brand-300"
            >
              {#if conversation.canShare}
                <Bot class="size-3.5" aria-hidden="true" />
              {:else}
                <EyeOff class="size-3.5" aria-hidden="true" />
              {/if}
            </span>
            <span class="block truncate text-sm font-medium leading-7">{conversation.title}</span>
            <div class="col-span-2 flex min-w-0 flex-col gap-2">
              <ShareGateRecipients
                label={m.sidebar_chrome_share_gate_people_needing_access()}
                recipients={conversation.missingMembers}
              />
              <ShareGateRecipients
                label={m.sidebar_chrome_share_gate_circles_needing_access()}
                recipients={conversation.missingCircles}
              />
              {#if !conversation.canShare}
                <p class="text-xs leading-relaxed text-muted-foreground">
                  {m.sidebar_chrome_share_gate_cannot_share()}
                </p>
              {/if}
            </div>
          </li>
        {/each}
      </ul>

      {#if addsCircleAccess}
        <p class="mt-3 text-sm leading-relaxed text-muted-foreground">
          {m.sidebar_chrome_share_gate_circle_warning()}
        </p>
      {/if}

      {#if failed}
        <p class="mt-3 text-sm text-destructive">
          {m.sidebar_chrome_share_gate_failed()}
        </p>
      {/if}
    </div>

    <ResponsiveDialog.Footer
      class="shrink-0 gap-2 p-5 pt-4"
      drawerClass="pb-[max(1.25rem,env(safe-area-inset-bottom))]"
    >
      <Button variant="ghost" onclick={onSkip} disabled={sharing}>
        {lockedOut === count
          ? m.sidebar_chrome_share_gate_post_anyway()
          : m.sidebar_chrome_share_gate_post_without_sharing()}
      </Button>
      {#if canShare}
        <Button
          class="min-h-11 bg-brand-600 text-white hover:bg-brand-700"
          onclick={onShare}
          disabled={sharing}
        >
          {sharing ? m.common_status_sharing() : m.sidebar_chrome_share_gate_share_and_post()}
        </Button>
      {/if}
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
