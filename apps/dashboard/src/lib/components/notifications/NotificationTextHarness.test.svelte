<script lang="ts">
  import type { CustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import type { ComponentProps } from "svelte";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { getAllContexts, setContext, untrack } from "svelte";
  import NotificationText from "$lib/components/notifications/NotificationText.svelte";

  interface Props extends ComponentProps<typeof NotificationText> {
    adapter: CustomEmojiAdapter;
    onContexts?: (contexts: Map<unknown, unknown>) => void;
  }

  const { adapter, onContexts, ...textProps }: Props = $props();

  setContext(ZERO_CONTEXT_KEY, { context: { memberId: "member-self" } });
  setCustomEmojiAdapter(untrack(() => adapter));
  untrack(() => onContexts)?.(getAllContexts());
</script>

<NotificationText {...textProps} />
