<script lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import type { Snippet } from "svelte";
  import { untrack } from "svelte";
  import {
    provideConversationDisclosure,
    provideDisclosureScope,
    useDisclosure,
  } from "$lib/components/agents/disclosure";
  import {
    provideStoryZero,
    STORY_COMPLETE,
    STORY_ERRORED,
    STORY_UNKNOWN,
  } from "$lib/components/zero/storyZero";
  import { provideItemDetailScope } from "./itemDetail";

  interface Props {
    children: Snippet;
    detail?: "loading" | "error" | TranscriptPart;
    openKey?: string;
  }

  const { children, detail = "loading", openKey }: Props = $props();

  const conversationId = $props.id();
  const messageId = "story-message";
  const preloaded = { cleanup: () => undefined, complete: Promise.resolve() };

  const detailView = () => {
    if (detail === "loading") return { current: undefined, details: STORY_UNKNOWN };
    if (detail === "error") return { current: undefined, details: STORY_ERRORED };

    return {
      current: { itemId: messageId, conversationId, part: detail },
      details: STORY_COMPLETE,
    };
  };

  provideStoryZero(detailView, { current: { preload: () => preloaded } });
  provideConversationDisclosure(() => conversationId);
  provideDisclosureScope(() => "story-chain");
  provideItemDetailScope(() => ({ conversationId, messageId, livePart: () => undefined }));

  const disclosure = useDisclosure(() => openKey);

  untrack(() => {
    if (openKey !== undefined) disclosure.set(true);
  });
</script>

{@render children()}
