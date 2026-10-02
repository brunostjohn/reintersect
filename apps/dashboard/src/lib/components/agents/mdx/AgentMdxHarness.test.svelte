<script lang="ts">
  import type { CustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import type { StreamdownProps } from "svelte-streamdown";
  import type { ComposerSend } from "$lib/components/agents/hooks/useComposerSend.svelte";
  import type { MessageAttachment } from "$lib/components/agents/model";
  import type { WebSearchSource } from "$lib/components/agents/parts/webSearchSources";
  import { setCustomEmojiAdapter, setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import AgentMarkdown from "./AgentMarkdown.svelte";
  import { setAttachmentContext } from "./attachmentContext";
  import { setCitationContext } from "./citationContext";
  import { setComposerSendContext } from "./composerSendContext";

  interface Props {
    content: string;
    queryClient?: QueryClient;
    composerSend?: ComposerSend;
    citations?: ReadonlyMap<string, WebSearchSource>;
    attachments?: readonly MessageAttachment[];
    customEmoji?: CustomEmojiAdapter;
    animation?: StreamdownProps["animation"];
    streaming?: boolean;
  }

  const {
    content,
    queryClient = new QueryClient(),
    composerSend,
    citations,
    attachments,
    customEmoji,
    animation,
    streaming,
  }: Props = $props();

  setIsPhoneContext();
  setMentionAdapter({
    search: () => Promise.resolve([]),
    imageResolver: () => undefined,
  });

  untrack(() => {
    if (composerSend !== undefined) {
      setComposerSendContext(composerSend);
    }

    if (customEmoji !== undefined) {
      setCustomEmojiAdapter(customEmoji);
    }

    setCitationContext(() => citations ?? new Map());
    setAttachmentContext(() => attachments ?? []);
  });
</script>

<QueryClientProvider client={queryClient}>
  <AgentMarkdown {content} {animation} {streaming} />
</QueryClientProvider>
