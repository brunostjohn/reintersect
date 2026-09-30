<script lang="ts">
  import type { RecapChatMessage, RecapPerson } from "@reintersect/recap-svelte";
  import type { CallChatReaction } from "$lib/components/calls/types";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { provideCallChatConversation } from "$lib/components/calls/panel/callChatSurface.svelte";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { STORY_CHAT } from "$lib/components/calls/stories/fixtures";
  import { makeStoryCustomEmojiAdapter } from "$lib/customEmoji";
  import MemberRecapChat from "./MemberRecapChat.svelte";
  import {
    provideRecapStoryZero,
    RECAP_STORY_CALL_ID,
    RECAP_STORY_TEAM_ID,
  } from "./recapStoryZero.svelte";

  interface Props {
    target?: string;
  }

  const { target }: Props = $props();

  const person = (id: string, name: string, memberId: string | null): RecapPerson => ({
    id,
    name,
    kind: memberId === null ? "guest" : "member",
    memberId,
    image: null,
    imageSrcset: undefined,
    joined: true,
    handle: null,
  });

  const PEOPLE = new Map(
    [
      person("participant-ada", "Ada Lovelace", "self"),
      person("participant-grace", "Grace Hopper", "story-1"),
      person("participant-alan", "Alan Turing", "story-2"),
      person("visitor", "Priya from Northwind", null),
    ].map((entry) => [entry.id, entry] as const),
  );

  const REACTIONS: readonly (readonly CallChatReaction[])[] = [
    [
      { emoji: "📌", count: 2, identities: ["member:self", "guest:visitor"] },
      { emoji: "👍", count: 1, identities: ["member:story-2"] },
    ],
    [{ emoji: "👀", count: 3, identities: ["member:story-1", "member:story-2", "member:self"] }],
  ];

  const chat: readonly RecapChatMessage[] = STORY_CHAT.map((message, index) => ({
    id: message.id,
    participantId: message.participantId,
    name: message.name,
    body: message.body,
    text: "",
    createdAt: message.createdAt,
    reactions: REACTIONS[index] ?? [],
  }));

  setIsPhoneContext();
  provideRecapStoryZero(() => ({ transcript: { segments: [], chat }, state: "ready" }));
  setCustomEmojiAdapter(makeStoryCustomEmojiAdapter());
  setContext(AUTH_CTX_KEY, { memberId: "self", orgId: "org-story", userId: "user-story" });
  provideCallChatConversation(() => ({
    callId: "call-story",
    postId: "post-story",
    teamId: "team-story-design",
    teamSlug: "design",
    title: "Design review",
    onQuoted: () => undefined,
  }));
</script>

<CallStoryFrame class="flex h-[520px] w-[min(420px,calc(100vw-2rem))] flex-col p-4">
  <MemberRecapChat
    callId={RECAP_STORY_CALL_ID}
    teamId={RECAP_STORY_TEAM_ID}
    people={PEOPLE}
    pane={{ target: target === undefined ? null : { key: target } }}
  />
</CallStoryFrame>
