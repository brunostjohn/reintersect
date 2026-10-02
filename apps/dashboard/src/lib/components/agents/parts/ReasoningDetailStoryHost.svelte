<script lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import type { Snippet } from "svelte";
  import { transcriptItemId } from "@reintersect/database/agentTranscript";
  import { Option, Record, Schema } from "effect";
  import { setContext, untrack } from "svelte";
  import {
    provideConversationDisclosure,
    provideDisclosureScope,
  } from "$lib/components/agents/disclosure";
  import { disclosureStore } from "$lib/components/agents/disclosure/disclosureStore.svelte";
  import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { provideItemDetailScope } from "./itemDetail";

  type StoryItemDetail = TranscriptPart | "loading" | "error";

  interface Props {
    children: Snippet;
    conversationId: string;
    details: Record.ReadonlyRecord<string, StoryItemDetail>;
    opened?: ReadonlyArray<string>;
  }

  const { children, conversationId, details, opened = [] }: Props = $props();

  const MESSAGE_ID = "story-message";
  const DISCLOSURE_SCOPE = "story";

  const STORY_SESSION = {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
  };

  const DetailArgs = Schema.Struct({ itemId: Schema.String });

  const LOADING_VIEW = { current: undefined, details: UNKNOWN };

  const detailOf = (itemId: string) =>
    Record.findFirst(
      details,
      (_, partIndex) => transcriptItemId(MESSAGE_ID, Number(partIndex)) === itemId,
    );

  const viewOf = (itemId: string, detail: StoryItemDetail) => {
    if (detail === "loading") return LOADING_VIEW;
    if (detail === "error") return { current: undefined, details: ERRORED };

    return { current: { itemId, conversationId, part: detail }, details: COMPLETE };
  };

  const viewFor = (args: unknown) =>
    Schema.decodeUnknownOption(DetailArgs)(args).pipe(
      Option.flatMap(({ itemId }) =>
        Option.map(detailOf(itemId), ([, detail]) => viewOf(itemId, detail)),
      ),
      Option.getOrElse(() => LOADING_VIEW),
    );

  const materialize = (
    _query: unknown,
    _refetch: () => void,
    _options: unknown,
    args: unknown,
  ) => ({
    ...viewFor(args),
    destroy: () => undefined,
    updateTTL: () => undefined,
  });

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_SESSION,
    current: { preload: () => ({ cleanup: () => undefined, complete: Promise.resolve() }) },
    destroyView: () => undefined,
    materialize,
  });

  provideConversationDisclosure(() => conversationId);
  provideDisclosureScope(() => DISCLOSURE_SCOPE);
  provideItemDetailScope(() => ({
    conversationId,
    messageId: MESSAGE_ID,
    livePart: () => undefined,
  }));

  untrack(() => {
    const intents = disclosureStore.conversation(conversationId);

    for (const key of opened) {
      intents.set(`${DISCLOSURE_SCOPE}/${key}`, { open: true, whileActive: false });
    }
  });
</script>

{@render children()}
