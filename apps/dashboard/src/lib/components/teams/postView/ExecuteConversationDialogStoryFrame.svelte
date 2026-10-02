<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { getContext, setContext, untrack } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { LastAgentKindStore } from "$lib/preferences/agentModel.svelte";
  import ExecuteConversationDialog from "./ExecuteConversationDialog.svelte";

  interface Props {
    agent?: ConversationType;
    submitting?: boolean;
  }

  const { agent = "reintersect", submitting = false }: Props = $props();

  const auth = useAuthContext();
  const zero = getContext<object>(ZERO_CONTEXT_KEY);
  const unsettled = () => ({ client: new Promise(() => {}), server: new Promise(() => {}) });

  let open = $state(true);

  setIsPhoneContext();
  untrack(() => new LastAgentKindStore(auth.userId).set(agent));

  if (untrack(() => submitting)) {
    setContext(ZERO_CONTEXT_KEY, { ...zero, mutate: unsettled, mutateRaw: unsettled });
  }
</script>

<ExecuteConversationDialog
  bind:open
  postId="executestorypost"
  teamId="executestoryteam"
  circle={{ emoji: "🚀", name: "Launch" }}
  source="actions_bar"
/>
