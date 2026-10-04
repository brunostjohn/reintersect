<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { CallChatMessage, CallDoIt, CallViewerKind } from "$lib/components/calls/types";
  import { setCustomEmojiAdapter, setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { provideGuestRichContent } from "$lib/components/calls/guest/guestCustomEmojiAdapter.svelte";
  import { chatAuthorOf, reduceCallChat } from "$lib/components/calls/room/callChat";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { STORY_NOW } from "$lib/components/calls/stories/fixtures";
  import { makeStoryCustomEmojiAdapter } from "$lib/customEmoji";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";
  import CallChat from "./CallChat.svelte";

  interface Props {
    messages: readonly CallChatMessage[];
    viewer?: CallViewerKind;
    disabled?: boolean;
    systemLines?: readonly CallDoIt[];
  }

  const { messages, viewer = "member", disabled = false, systemLines = [] }: Props = $props();

  const STORY_TEAM_ID = "team-story-design";

  const STORY_PEOPLE = [
    { id: "story-1", type: "person" as const, text: "Grace Hopper" },
    { id: "story-2", type: "person" as const, text: "Alan Turing" },
  ];

  let chat = $state.raw(untrack(() => messages));

  setIsPhoneContext();

  if (untrack(() => viewer === "member")) {
    setStoryZero(() => ({ current: [], details: COMPLETE }));
    setSendKeyPreferencesContext("user-story");
    setMentionAdapter({
      search: (query) =>
        Promise.resolve(
          STORY_PEOPLE.filter(({ text }) => text.toLowerCase().includes(query.toLowerCase())),
        ),
    });
    setCustomEmojiAdapter(makeStoryCustomEmojiAdapter());
    setContext(AUTH_CTX_KEY, { memberId: "self", orgId: "org-story", userId: "user-story" });
  } else {
    provideGuestRichContent(() => chat);
  }

  const identity = $derived(viewer === "member" ? "member:self" : "guest:participant-you");

  const send = (body: JSONContent) => {
    chat = [
      ...chat,
      {
        id: `story-sent-${chat.length}`,
        ...chatAuthorOf({
          identity,
          participantId: undefined,
          self: { name: "Ada Lovelace", image: null },
        }),
        body,
        createdAt: STORY_NOW,
        reactions: [],
      },
    ];
  };

  const react = (messageId: string, emoji: string) => {
    chat = reduceCallChat(chat, { type: "reaction_toggled", messageId, identity, emoji });
  };

  const retry = (id: string) => {
    chat = chat.map((message) =>
      message.id === id ? { ...message, failed: false, pending: false } : message,
    );
  };
</script>

<CallStoryFrame class="flex h-[560px] w-full max-w-[360px] flex-col border-r border-border/70">
  <CallChat
    messages={chat}
    {viewer}
    selfIdentity={identity}
    teamId={STORY_TEAM_ID}
    {disabled}
    {systemLines}
    onSend={send}
    onRetry={retry}
    onReact={react}
  />
</CallStoryFrame>
