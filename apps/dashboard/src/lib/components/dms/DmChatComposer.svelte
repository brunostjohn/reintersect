<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { useDmReintersect } from "$lib/components/chatSurface/dmReintersect.svelte";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import ChatComposer from "$lib/components/circleChat/composer/ChatComposer.svelte";
  import { shouldAutofocusComposer } from "$lib/composerAutofocus";

  interface Props {
    partnerId: string;
    partnerName: string;
    autofocus?: boolean;
  }

  const { partnerId, partnerName, autofocus = shouldAutofocusComposer() }: Props = $props();

  const interaction = useChatInteraction();
  const reintersect = useDmReintersect(() => partnerId);

  let composer = $state<ReturnType<typeof ChatComposer>>();

  export const focus = () => composer?.focus();
</script>

<ChatComposer
  bind:this={composer}
  placeholder={() =>
    partnerName
      ? m.dms_chat_composer_placeholder({ name: partnerName })
      : m.dms_chat_composer_placeholder_unnamed()}
  draftScope="message"
  draftId={() => partnerId}
  sendSurface="messages"
  {reintersect}
  replyTarget={interaction.replyTarget}
  onclearreply={interaction.clearReply}
  oneditlast={interaction.editLastOwnMessage}
  bindInsert={interaction.bindComposer}
  {autofocus}
/>
