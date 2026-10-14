<script lang="ts">
  import type { ReplyWithContent } from "$lib/components/circleChat/quotes/types";
  import type { InlineReplyTarget } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { useCircleChatReintersect } from "$lib/components/chatSurface/circleReintersect.svelte";
  import CirclePeekHint from "$lib/components/circlesAll/CirclePeekHint.svelte";
  import { MentionShareGate, useMentionShareGate } from "$lib/components/mentionShareGate";
  import { shouldAutofocusComposer } from "$lib/composerAutofocus";
  import ChatComposer from "./ChatComposer.svelte";

  interface Props {
    teamId: string;
    circleName: string | null | undefined;
    circleEmoji?: string | null;
    postId?: string;
    conversationTitle?: string;
    placeholder?: string;
    replyTarget?: InlineReplyTarget | null;
    onclearreply?: () => void;
    oneditlast?: () => boolean;
    bindInsert?: (insert: ReplyWithContent) => () => void;
    autofocus?: boolean;
  }

  const {
    teamId,
    circleName,
    circleEmoji = null,
    postId,
    conversationTitle,
    placeholder,
    replyTarget = null,
    onclearreply,
    oneditlast,
    bindInsert,
    autofocus = shouldAutofocusComposer(),
  }: Props = $props();

  const shareGate = useMentionShareGate({
    audience: () => ({ kind: "circle", id: teamId, name: circleName ?? "", emoji: circleEmoji }),
    surface: "reply",
  });

  // svelte-ignore state_referenced_locally
  const isPane = postId !== undefined;
  const reintersect = useCircleChatReintersect({ teamId: () => teamId, pane: isPane });

  const editorPlaceholder = () => {
    if (placeholder) return placeholder;
    if (conversationTitle) {
      return m.circle_chat_composer_pane_placeholder({ title: conversationTitle });
    }

    return circleName
      ? m.circle_chat_composer_placeholder({ circle: circleName })
      : m.circle_chat_composer_placeholder_unnamed();
  };

  let composer = $state<ReturnType<typeof ChatComposer>>();

  export const focus = () => composer?.focus();
</script>

<ChatComposer
  bind:this={composer}
  placeholder={editorPlaceholder}
  draftScope={isPane ? "circleChatPane" : "circleChat"}
  draftId={() => postId ?? teamId}
  sendSurface="circleChat"
  {reintersect}
  polls={isPane}
  quotes
  {replyTarget}
  {onclearreply}
  {oneditlast}
  {bindInsert}
  {autofocus}
  guard={shareGate.guard}
>
  {#snippet footer()}
    {#if !isPane}
      <CirclePeekHint {teamId} {circleName} />
    {/if}
  {/snippet}
</ChatComposer>

<MentionShareGate gate={shareGate} />
