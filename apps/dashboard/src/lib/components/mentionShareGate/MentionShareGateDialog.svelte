<script lang="ts">
  import type { GatedConversation } from "./types";
  import Bot from "@lucide/svelte/icons/bot";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import { Button, ResponsiveDialog } from "@reintersect/ui";

  interface Props {
    open: boolean;
    audienceName: string;
    canShare: boolean;
    conversations: ReadonlyArray<GatedConversation>;
    failed: boolean;
    sharing: boolean;
    onCancel: () => void;
    onShare: () => void;
    onSkip: () => void;
  }

  const {
    open,
    audienceName,
    canShare,
    conversations,
    failed,
    sharing,
    onCancel,
    onShare,
    onSkip,
  }: Props = $props();

  const count = $derived(conversations.length);
  const headline = $derived(
    count === 1 ? "One conversation isn’t shared yet" : `${count} conversations aren’t shared yet`,
  );
  const lockedOut = $derived(conversations.filter(({ canShare: allowed }) => !allowed).length);
</script>

<ResponsiveDialog.Root
  bind:open={() => open, (value) => (value ? undefined : onCancel())}
  drawerRepositionInputs={false}
>
  <ResponsiveDialog.Content
    class="flex max-h-[85dvh] flex-col gap-0 overflow-clip p-0 sm:max-w-[32rem] sm:rounded-xl"
    drawerClass="max-h-[88dvh]"
  >
    <ResponsiveDialog.Header class="shrink-0 space-y-1.5 p-5 pb-4 text-left" dialogClass="pr-12">
      <ResponsiveDialog.Title class="text-base">{headline}</ResponsiveDialog.Title>
      <ResponsiveDialog.Description class="text-sm">
        The people you’re posting to can’t open what you mentioned. Share now, or post as is: they
        will still see the conversation title on the chip, but it won’t open for them.
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>

    <div class="min-h-0 flex-1 overflow-y-auto px-5 pb-1">
      <ul class="flex flex-col gap-1.5">
        {#each conversations as conversation (conversation.id)}
          <li
            class="flex min-w-0 items-center gap-2.5 rounded-lg border border-border/70 bg-muted/40 px-3 py-2.5"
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
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-medium leading-tight"
                >{conversation.title}</span
              >
              <span class="mt-0.5 block text-xs leading-tight text-muted-foreground">
                {conversation.canShare
                  ? `Will be shared with ${audienceName}`
                  : "Someone else owns this one, so you can’t share it"}
              </span>
            </span>
          </li>
        {/each}
      </ul>

      {#if failed}
        <p class="mt-3 text-sm text-destructive">
          Sharing didn’t go through. Try again, or post without sharing.
        </p>
      {/if}
    </div>

    <ResponsiveDialog.Footer
      class="shrink-0 gap-2 p-5 pt-4"
      drawerClass="pb-[max(1.25rem,env(safe-area-inset-bottom))]"
    >
      <Button variant="ghost" onclick={onSkip} disabled={sharing}>
        {lockedOut === count ? "Post anyway" : "Post without sharing"}
      </Button>
      {#if canShare}
        <Button
          class="min-h-11 bg-brand-600 text-white hover:bg-brand-700"
          onclick={onShare}
          disabled={sharing}
        >
          {sharing ? "Sharing…" : "Share and post"}
        </Button>
      {/if}
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
