<script lang="ts">
  import Share2 from "@lucide/svelte/icons/share-2";
  import { Button, cn, Drawer, IsPhone, Popover, Tooltip } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import { testIdProps } from "$lib/utils";
  import ShareConversationContent from "./ShareConversationContent.svelte";
  import { shareSurfaceDescription } from "./shareCopy";

  interface Props {
    conversationId: string;
    onLeft?: () => void;
  }

  const { conversationId, onLeft }: Props = $props();

  const auth = useAuthContext();
  const isPhone = new IsPhone();

  const convo = useZeroQuery(() => queries.ai.conversation({ id: conversationId }));
  const description = $derived(shareSurfaceDescription(convo.current?.memberId === auth.memberId));

  let open = $state(false);

  const handleLeft = () => {
    open = false;
    onLeft?.();
  };

  const handleDone = () => {
    open = false;
  };
</script>

{#if isPhone.current}
  <Drawer.Root bind:open fixed repositionInputs={false}>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Drawer.Trigger>

    <Drawer.Content class="max-h-[85dvh] overflow-hidden">
      <Drawer.Header class="text-left">
        <Drawer.Title>Share conversation</Drawer.Title>
        <Drawer.Description>{description}</Drawer.Description>
      </Drawer.Header>

      <div class="min-w-0 overflow-y-auto px-4 pb-6">
        <ShareConversationContent {conversationId} onLeft={handleLeft} onDone={handleDone} />
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open>
    <Popover.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Popover.Trigger>

    <Popover.Content
      align="end"
      class="w-96 p-4"
      {...testIdProps("shareConversationPopoverContent")}
    >
      <div class="mb-5 flex flex-col gap-1">
        <p class="text-sm font-semibold">Share conversation</p>
        <p class="text-muted-foreground text-xs">{description}</p>
      </div>

      <ShareConversationContent {conversationId} onLeft={handleLeft} onDone={handleDone} />
    </Popover.Content>
  </Popover.Root>
{/if}

{#snippet trigger(props: Record<string, unknown>)}
  <Tooltip.Provider>
    <Tooltip.Root delayDuration={700}>
      <Tooltip.Trigger>
        {#snippet child({ props: tooltipProps })}
          <span {...tooltipProps} class="inline-flex">
            <Button
              {...props}
              size="icon"
              variant="ghost"
              aria-label="Share conversation"
              class={cn(
                "bg-background/60 text-muted-foreground rounded-full backdrop-blur",
                { "border-border/60 border": isPhone.current, "bg-accent text-primary": open },
              )}
            >
              <Share2 class="size-4" />
            </Button>
          </span>
        {/snippet}
      </Tooltip.Trigger>

      <Tooltip.Content side="bottom">
        <p>Share conversation</p>
      </Tooltip.Content>
    </Tooltip.Root>
  </Tooltip.Provider>
{/snippet}
