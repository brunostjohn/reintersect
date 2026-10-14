<script lang="ts">
  import { setContext } from "svelte";
  import ChatTypingSlot from "./ChatTypingSlot.svelte";

  interface Props {
    initialTypers: ReadonlyArray<string>;
    initialLatestAgentMessageId: string | null;
    initialShown?: boolean;
  }

  const { initialTypers, initialLatestAgentMessageId, initialShown = true }: Props = $props();

  // svelte-ignore state_referenced_locally
  let typers = $state.raw([...initialTypers]);
  // svelte-ignore state_referenced_locally
  let latestAgentMessageId = $state(initialLatestAgentMessageId);
  // svelte-ignore state_referenced_locally
  let shown = $state(initialShown);

  setContext("chat-typing-slot-harness", {
    get activeTypers() {
      return typers;
    },
  });

  export const setTypers = (next: ReadonlyArray<string>) => {
    typers = [...next];
  };
  export const setLatestAgentMessageId = (next: string | null) => {
    latestAgentMessageId = next;
  };
  export const setShown = (next: boolean) => {
    shown = next;
  };
</script>

<ChatTypingSlot {shown} {latestAgentMessageId} />
