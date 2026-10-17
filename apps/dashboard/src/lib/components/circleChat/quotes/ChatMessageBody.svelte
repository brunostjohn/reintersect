<script module lang="ts">
  const GIF_FRAME = "[&_.tiptap-image]:overflow-hidden [&_.tiptap-image]:rounded-xl";
</script>

<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { Attachment } from "svelte/attachments";
  import type { HostedIntegrationBlocks } from "$lib/components/editor/adapters/integrationBlockRows";
  import type { ReplyWithContent } from "./types";
  import { MaybeStaticContent, READ_ONLY_COMPACT_CONFIG } from "@reintersect/tiptap-svelte";
  import { REPLY_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
  import { cn } from "@reintersect/ui/utils";
  import { provideHostedIntegrationBlocks } from "$lib/components/editor/adapters/hostedIntegrationBlocks";
  import ChatBodyQuoteSurface from "./ChatBodyQuoteSurface.svelte";

  interface Props {
    messageId: string;
    content: JSONContent;
    memoKey: string;
    integrationBlocks?: HostedIntegrationBlocks;
    gif?: boolean;
    onquote?: ReplyWithContent;
    class?: string;
  }

  const {
    messageId,
    content,
    memoKey,
    integrationBlocks,
    gif = false,
    onquote,
    class: className,
  }: Props = $props();

  provideHostedIntegrationBlocks(() => integrationBlocks);

  let engaged = $state(false);
  let quoteSurface = $state.raw<Attachment<HTMLElement>>();

  const engage = () => {
    engaged = true;
  };
</script>

{#if engaged}
  <ChatBodyQuoteSurface {messageId} {onquote} bind:attachment={quoteSurface} />
{/if}

<MaybeStaticContent
  {content}
  {memoKey}
  type="comments"
  config={READ_ONLY_COMPACT_CONFIG}
  imageColumn={REPLY_IMAGE_COLUMN}
  data-anchor-kind="reply"
  data-anchor-id={messageId}
  data-chat-body={messageId}
  class={cn("text-base", gif && GIF_FRAME, className)}
  onpointerdown={engage}
  onselectstart={engage}
  {@attach quoteSurface}
/>
