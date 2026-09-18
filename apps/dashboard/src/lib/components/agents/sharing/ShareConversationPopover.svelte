<script lang="ts">
  import Share2 from "@lucide/svelte/icons/share-2";
  import UserRoundPlus from "@lucide/svelte/icons/user-round-plus";
  import { Button, Drawer, IsPhone, Popover } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import AvatarStack from "$lib/components/agents/rows/AvatarStack.svelte";
  import {
    conversationHasShares,
    conversationSharedWithCount,
    conversationShareEntries,
  } from "$lib/components/agents/rows/shareEntries";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import { testIdProps } from "$lib/utils";
  import ShareConversationDialog from "./ShareConversationDialog.svelte";
  import SharedAccessList from "./SharedAccessList.svelte";
  import { useConversationShares } from "./useConversationShares.svelte";

  interface Props {
    conversationId: string;
    onLeft?: () => void;
  }

  const { conversationId, onLeft }: Props = $props();

  const auth = useAuthContext();
  const isPhone = new IsPhone();
  const convo = useZeroQuery(() => queries.ai.conversation({ id: conversationId }));
  const isOwner = $derived(convo.current?.memberId === auth.memberId);
  const hasShares = $derived(convo.current !== undefined && conversationHasShares(convo.current));
  const entries = $derived(
    convo.current && hasShares ? conversationShareEntries(convo.current) : [],
  );
  const shares = useConversationShares(() => ({ conversationId, onLeft }));
  let open = $state(false);
  let addOpen = $state(false);

  const addPeople = () => {
    open = false;
    addOpen = true;
  };
</script>

{#if isPhone.current}
  <Drawer.Root bind:open fixed repositionInputs={false}>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content class="max-h-[85dvh] bg-primary-foreground">
      <Drawer.Header class="px-6 pb-2 text-left">
        <Drawer.Title class="text-xs font-semibold text-muted-foreground"
          >In this conversation</Drawer.Title
        >
      </Drawer.Header>
      <div class="overflow-y-auto px-4 pb-6">{@render menu()}</div>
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
      sideOffset={6}
      class="w-[264px] rounded-xl border-card-foreground/15 bg-primary-foreground p-1 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      {...testIdProps("shareConversationPopoverContent")}
    >
      <h2 class="px-2 py-1.5 text-xs font-semibold text-muted-foreground">In this conversation</h2>
      {@render menu()}
    </Popover.Content>
  </Popover.Root>
{/if}

<ShareConversationDialog {conversationId} bind:open={addOpen} />

{#snippet menu()}
  {#if convo.current}
    <SharedAccessList
      owner={convo.current.member}
      circleGrants={convo.current.sharedWithCircles ?? []}
      memberGrants={convo.current.sharedWithMembers ?? []}
      {isOwner}
      {shares}
    />
    {#if isOwner}
      <div class="mx-1 my-1.5 h-px bg-card-foreground/10"></div>
      <Button
        variant="ghost"
        class="h-9 w-full justify-start gap-2.5 rounded-lg px-2 text-sm font-normal hover:bg-muted/50"
        onclick={addPeople}
      >
        <span class="grid w-6 place-items-center text-muted-foreground"
          ><UserRoundPlus class="size-4" /></span
        >
        Add people or circles
      </Button>
    {/if}
  {/if}
{/snippet}

{#snippet trigger(props: Record<string, unknown>)}
  <Button
    {...props}
    variant="ghost"
    aria-label="Share conversation"
    class="group/share h-9 gap-1 rounded-full border border-transparent bg-primary-foreground py-0 pl-1.5 pr-1.5 hover:bg-accent"
  >
    {#if hasShares && convo.current}
      <AvatarStack
        {entries}
        size="md"
        sharedWithCount={conversationSharedWithCount(convo.current)}
      />
    {/if}
    <span class="grid size-[26px] place-items-center [&_svg]:size-[15px]"
      ><Share2 class="size-[15px] text-foreground" /></span
    >
  </Button>
{/snippet}
