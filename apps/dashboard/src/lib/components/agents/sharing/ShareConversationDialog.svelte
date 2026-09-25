<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Dialog, Drawer, IsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import ShareConversationContent from "./ShareConversationContent.svelte";
  import { shareSurfaceDescription } from "./shareCopy";

  interface Props {
    conversationId: string;
    open?: boolean;
    onLeft?: () => void;
  }

  let { conversationId, open = $bindable(false), onLeft }: Props = $props();

  const auth = useAuthContext();
  const isPhone = new IsPhone();

  const convo = useZeroQuery(() => queries.ai.conversation({ id: conversationId }));
  const description = $derived(shareSurfaceDescription(convo.current?.memberId === auth.memberId));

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
    <Drawer.Content class="max-h-[85dvh] overflow-hidden">
      <Drawer.Header class="text-left">
        <Drawer.Title>{m.common_actions_share_conversation()}</Drawer.Title>
        <Drawer.Description>{description}</Drawer.Description>
      </Drawer.Header>

      <div class="min-w-0 overflow-y-auto px-4 pb-6">
        <ShareConversationContent {conversationId} onLeft={handleLeft} onDone={handleDone} />
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root bind:open>
    <Dialog.Content class="sm:max-w-lg">
      <Dialog.Header class="pb-1">
        <Dialog.Title>{m.common_actions_share_conversation()}</Dialog.Title>
        <Dialog.Description>{description}</Dialog.Description>
      </Dialog.Header>

      <ShareConversationContent {conversationId} onLeft={handleLeft} onDone={handleDone} />
    </Dialog.Content>
  </Dialog.Root>
{/if}
