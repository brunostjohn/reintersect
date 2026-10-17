<script lang="ts">
  import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
  import { m } from "@reintersect/copy/messages";
  import { Dialog, Drawer, IsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { conversationTurnState } from "@reintersect/zero/helpers";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import PublicLinkDialog from "$lib/components/publicLinks/PublicLinkDialog.svelte";
  import { usePublicLink } from "$lib/components/publicLinks/usePublicLink.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import ShareConversationDialog from "./ShareConversationDialog.svelte";
  import SharedAccessMenu from "./SharedAccessMenu.svelte";
  import { shareSurfaceDescription } from "./shareCopy";
  import { useConversationShares } from "./useConversationShares.svelte";

  interface Props {
    conversationId: string;
    open?: boolean;
    onLeft?: () => void;
  }

  let { conversationId, open = $bindable(false), onLeft }: Props = $props();

  const auth = useAuthContext();
  const isPhone = new IsPhone();
  const convo = useZeroQuery(() => queries.ai.conversation({ id: conversationId }));
  const isOwner = $derived(convo.current?.memberId === auth.memberId);
  const shares = useConversationShares(() => ({ conversationId, onLeft }));
  let addOpen = $state(false);
  let publicOpen = $state(false);

  const publicSource = $derived<PublicLinkSource | undefined>(
    convo.current && {
      kind: "agentChat",
      conversationId,
      ownerMemberId: convo.current.memberId,
      eventCount: conversationTurnState(convo.current).eventCount,
    },
  );
  const publicLink = usePublicLink(() => publicSource);
  const publicLinkRow = $derived.by(() => {
    if (publicLink.link === undefined && !publicLink.ready) return undefined;

    return {
      on: publicLink.link !== undefined,
      onOpen: publicLink.shareable ? openPublicLink : undefined,
    };
  });

  const addPeople = () => {
    open = false;
    addOpen = true;
  };

  const openPublicLink = () => {
    open = false;
    publicOpen = true;
  };
</script>

{#if isPhone.current}
  <Drawer.Root bind:open fixed repositionInputs={false}>
    <Drawer.Content class="max-h-[85dvh] bg-primary-foreground">
      <Drawer.Header class="px-6 pb-2 text-left">
        <Drawer.Title class="text-xs font-semibold text-muted-foreground"
          >{m.agents_share_in_this_conversation()}</Drawer.Title
        >
        <Drawer.Description class="sr-only">{shareSurfaceDescription(isOwner)}</Drawer.Description>
      </Drawer.Header>
      <div class="overflow-y-auto px-4 pb-6">{@render menu()}</div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root bind:open>
    <Dialog.Content class="sm:max-w-sm">
      <Dialog.Header class="pb-1">
        <Dialog.Title class="text-xs font-semibold text-muted-foreground"
          >{m.agents_share_in_this_conversation()}</Dialog.Title
        >
        <Dialog.Description class="sr-only">{shareSurfaceDescription(isOwner)}</Dialog.Description>
      </Dialog.Header>
      {@render menu()}
    </Dialog.Content>
  </Dialog.Root>
{/if}

<ShareConversationDialog {conversationId} bind:open={addOpen} {onLeft} />

{#if publicSource && publicLink.visible}
  <PublicLinkDialog bind:open={publicOpen} source={publicSource} entry="chat_share" />
{/if}

{#snippet menu()}
  {#if convo.current}
    <SharedAccessMenu
      conversation={convo.current}
      {isOwner}
      {shares}
      onAddPeople={addPeople}
      publicLink={publicLinkRow}
    />
  {/if}
{/snippet}
