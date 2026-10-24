<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type { JSONContent } from "@tiptap/core";
  import { setIsPhoneContext, Toaster } from "@reintersect/ui";
  import { getContext, setContext, untrack } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { LastAgentKindStore } from "$lib/preferences/agentModel.svelte";
  import ExecuteConversationDialog from "./ExecuteConversationDialog.svelte";

  interface Props {
    agent?: ConversationType;
    submitting?: boolean;
    fails?: boolean;
    note?: JSONContent;
    failureMessage?: string;
  }

  const {
    agent = "reintersect",
    submitting = false,
    fails = false,
    note,
    failureMessage,
  }: Props = $props();

  const auth = useAuthContext();
  const zero = getContext<object>(ZERO_CONTEXT_KEY);
  const unsettled = () => ({ client: new Promise(() => {}), server: new Promise(() => {}) });
  const rejected = () => ({
    client: Promise.resolve({
      type: "error" as const,
      error: { type: "app" as const, message: "The run couldn't start" },
    }),
    server: new Promise(() => {}),
  });

  let open = $state(true);

  setIsPhoneContext();
  untrack(() => new LastAgentKindStore(auth.userId).set(agent));

  if (untrack(() => submitting)) {
    setContext(ZERO_CONTEXT_KEY, { ...zero, mutate: unsettled, mutateRaw: unsettled });
  } else if (untrack(() => fails)) {
    setContext(ZERO_CONTEXT_KEY, { ...zero, mutate: rejected, mutateRaw: rejected });
  }
</script>

<ExecuteConversationDialog
  bind:open
  postId="executestorypost"
  teamId="executestoryteam"
  circle={{ emoji: "🚀", name: "Launch" }}
  source="actions_bar"
  {note}
  {failureMessage}
/>

<Toaster />
