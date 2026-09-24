<script lang="ts">
  import type { MessageFeedbackApi } from "$lib/components/agents/hooks";
  import type { MessageFeedback } from "$lib/components/agents/model";
  import { MessageKit, setIsPhoneContext } from "@reintersect/ui";
  import MessageFeedbackActions from "./MessageFeedbackActions.svelte";

  interface Props {
    feedback?: MessageFeedback;
    open?: boolean;
  }

  const { feedback: recorded, open: initiallyOpen = false }: Props = $props();

  setIsPhoneContext();

  // svelte-ignore state_referenced_locally
  let feedback = $state(recorded);
  // svelte-ignore state_referenced_locally
  let open = $state(initiallyOpen);

  const api: MessageFeedbackApi = {
    clear: () => {
      feedback = undefined;

      return Promise.resolve();
    },
    set: ({ id, rating, reason }) => {
      feedback = { id, rating, reason };

      return Promise.resolve();
    },
  };
</script>

<div class="flex min-h-[26rem] items-end justify-center bg-background p-8">
  <div class="w-full max-w-lg">
    <p class="text-sm leading-relaxed">
      The queue drains oldest first, so a message you add now lands behind the two already waiting.
      Reorder them from the panel if something needs to jump ahead.
    </p>

    <MessageKit.Actions class="-ml-2.5 mt-4 flex gap-0">
      <MessageFeedbackActions
        assistantMessageId="assistant-story"
        {feedback}
        {api}
        interactive
        bind:open
      />
    </MessageKit.Actions>
  </div>
</div>
