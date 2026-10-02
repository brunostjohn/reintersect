<script lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import type { Snippet } from "svelte";
  import type { ChainPart } from "$lib/components/agents/parts/types";
  import type { HarnessToolTimings } from "./types";
  import { untrack } from "svelte";
  import {
    provideConversationDisclosure,
    provideDisclosureScope,
  } from "$lib/components/agents/disclosure";
  import { disclosureStore } from "$lib/components/agents/disclosure/disclosureStore.svelte";
  import { provideItemDetailScope } from "$lib/components/agents/parts/itemDetail";
  import {
    provideStoryZero,
    STORY_COMPLETE,
    STORY_ERRORED,
    STORY_UNKNOWN,
  } from "$lib/components/zero/storyZero";
  import { projectHarnessDetail } from "./harnessItems";

  type StoryDetail = "ready" | "loading" | "error";

  interface Props {
    fullParts: ReadonlyMap<number, ChainPart>;
    live: boolean;
    toolTiming?: HarnessToolTimings;
    detail?: StoryDetail;
    opened?: ReadonlyArray<string>;
    children: Snippet;
  }

  const { fullParts, live, toolTiming, detail = "ready", opened = [], children }: Props = $props();

  const MESSAGE_ID = "story-message";
  const DISCLOSURE_SCOPE = "story-chain";
  const PRELOADED = { cleanup: () => undefined, complete: Promise.resolve() };

  const conversationId = $props.id();

  const detailView = () => {
    if (detail === "loading") return { current: undefined, details: STORY_UNKNOWN };
    if (detail === "error") return { current: undefined, details: STORY_ERRORED };

    return { current: undefined, details: STORY_COMPLETE };
  };

  const livePart = (partIndex: number) =>
    detail === "ready" ? (fullParts.get(partIndex) as TranscriptPart | undefined) : undefined;

  provideStoryZero(detailView, { current: { preload: () => PRELOADED } });
  provideConversationDisclosure(() => conversationId);
  provideDisclosureScope(() => DISCLOSURE_SCOPE);
  provideItemDetailScope(() => ({
    conversationId,
    messageId: MESSAGE_ID,
    livePart,
    project: projectHarnessDetail({ live, toolTiming }),
  }));

  untrack(() => {
    const intents = disclosureStore.conversation(conversationId);

    for (const key of opened) {
      intents.set(`${DISCLOSURE_SCOPE}/${key}`, { open: true, whileActive: false });
    }
  });
</script>

{@render children()}
