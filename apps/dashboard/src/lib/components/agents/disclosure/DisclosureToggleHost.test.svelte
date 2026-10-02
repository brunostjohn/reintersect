<script lang="ts">
  import DisclosureToggle from "./DisclosureToggle.test.svelte";
  import { provideConversationDisclosure, provideDisclosureScope } from "./disclosureStore.svelte";

  interface Props {
    conversationId?: string;
    scope: string;
    disclosureKey?: string;
    defaultOpen?: boolean;
    active?: boolean;
    visible?: boolean;
  }

  const {
    conversationId,
    scope,
    disclosureKey,
    defaultOpen,
    active,
    visible = true,
  }: Props = $props();

  provideConversationDisclosure(() => conversationId);
  provideDisclosureScope(() => scope);
</script>

{#if visible}
  <DisclosureToggle {disclosureKey} {defaultOpen} {active} />
{/if}
