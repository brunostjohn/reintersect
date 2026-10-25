<script lang="ts">
  import {
    UPLOAD_PROVIDER_CONTEXT_KEY,
    type UploadProviderContext,
  } from "@reintersect/tiptap-svelte";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { createChatComposerAttachments } from "$lib/components/circleChat/composer/chatComposerAttachments.svelte";
  import { provideChatFileUpload } from "$lib/components/circleChat/composer/chatFileUpload";
  import { ADA } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";

  const pending = () => new Promise<never>(() => undefined);
  const uploads: UploadProviderContext = {
    uploadMutationOptions: { mutationFn: pending },
    videoUpload: { create: pending, complete: pending, onFailed: () => undefined },
  };

  setQueryClientContext(new QueryClient());
  setContext(UPLOAD_PROVIDER_CONTEXT_KEY, uploads);
  provideChatFileUpload(pending);

  const interaction = useChatInteraction();
  const attachments = createChatComposerAttachments();

  const reply = () =>
    interaction.reply({
      kind: "message",
      messageId: `message-in-${interaction.teamSlug}`,
      streamEntryId: null,
      author: ADA,
      snippet: "Can we ship Friday?",
      attachmentCount: 0,
    });

  const attach = () =>
    attachments.add([new File(["zip"], "launch-assets.zip", { type: "application/zip" })]);
</script>

<button type="button" onclick={reply}>Reply</button>
<button type="button" onclick={attach}>Attach</button>
<output data-testid="reply-target">{interaction.replyTarget?.messageId ?? ""}</output>
<output data-testid="staged-attachments">{attachments.items.length}</output>
