<script module lang="ts">
  import type { CallChatMessage } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import { STORY_CHAT, STORY_NOW, storyChatBody } from "$lib/components/calls/stories/fixtures";
  import { STORY_DO_ITS } from "$lib/components/calls/stories/liveFixtures";
  import CircleWritableStoryFrame from "$lib/components/connect/CircleWritableStoryFrame.svelte";
  import CallChat from "./CallChat.svelte";
  import CallChatPlayground from "./CallChatPlayground.svelte";

  const RICH: CallChatMessage = {
    id: "chat-rich",
    participantId: "participant-grace",
    kind: "member",
    memberId: "story-1",
    name: "Grace Hopper",
    image: null,
    imageTransformedAt: null,
    body: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "mention",
              attrs: { id: "story-2", text: "Alan Turing", itemType: "person" },
            },
            { type: "text", text: " can you take the " },
            { type: "text", marks: [{ type: "bold" }], text: "annual toggle" },
            { type: "text", text: "? 🙏" },
          ],
        },
      ],
    },
    createdAt: STORY_NOW - 60_000,
    reactions: [],
  };
  const THREAD = [...STORY_CHAT, RICH];
  const REACTED = THREAD.map((message, index) => ({
    ...message,
    reactions:
      [
        [
          { emoji: "👍", count: 3, identities: ["member:self", "member:story-1", "guest:visitor"] },
          { emoji: "💯", count: 1, identities: ["member:story-2"] },
        ],
        [
          { emoji: "🎉", count: 1, identities: ["member:story-1"] },
          { emoji: "👀", count: 2, identities: ["member:story-2", "guest:visitor"] },
          { emoji: "🔥", count: 2, identities: ["member:self", "member:story-2"] },
        ],
        [{ emoji: "✅", count: 1, identities: ["guest:visitor"] }],
        [
          { emoji: "🙏", count: 1, identities: ["member:story-2"] },
          { emoji: "❤️", count: 2, identities: ["member:story-1", "guest:visitor"] },
          { emoji: "😂", count: 1, identities: ["member:story-2"] },
        ],
      ][index] ?? [],
  }));
  const mine = (text: string, flags: Partial<CallChatMessage>): CallChatMessage => ({
    id: `mine-${text.length}`,
    participantId: "member:self",
    kind: "member",
    memberId: "self",
    name: "Ada Lovelace",
    image: null,
    imageTransformedAt: null,
    body: storyChatBody(text),
    createdAt: STORY_NOW - 30_000,
    reactions: [],
    ...flags,
  });
  const LONG_THREAD = Array.from({ length: 8 }, (_, round) =>
    STORY_CHAT.map((message, index) => ({
      ...message,
      id: `long-${round}-${index}`,
      createdAt: STORY_NOW - (24 - round * 3 - index) * 4 * 60_000,
    })),
  ).flat();

  const CUSTOM_EMOJI_BODY = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Pricing page is live " },
          { type: "customEmoji", attrs: { id: "emoji-1", name: "shipit" } },
        ],
      },
    ],
  };
  const CUSTOM_EMOJI_REACTIONS = [
    { emoji: "custom:emoji-2", count: 2, identities: ["member:self", "member:story-2"] },
    { emoji: "custom:emoji-removed", count: 1, identities: ["guest:visitor"] },
    { emoji: "👍", count: 1, identities: ["member:story-1"] },
  ];
  const CUSTOM: CallChatMessage = {
    ...RICH,
    id: "chat-custom",
    body: CUSTOM_EMOJI_BODY,
    createdAt: STORY_NOW - 20_000,
    reactions: CUSTOM_EMOJI_REACTIONS,
  };
  const storyOrigin = globalThis.location?.origin ?? "";
  const GUEST_LEGEND = [
    {
      id: "emoji-1",
      name: "shipit",
      image: `${storyOrigin}/favicon.svg`,
      imageTransformedAt: null,
      animated: false,
      deleted: false,
    },
    {
      id: "emoji-2",
      name: "party-parrot",
      image: `${storyOrigin}/pwa-64x64.png`,
      imageTransformedAt: null,
      animated: false,
      deleted: false,
    },
  ];
  const GUEST_CUSTOM: CallChatMessage = {
    ...CUSTOM,
    reactions: CUSTOM_EMOJI_REACTIONS.filter(({ emoji }) => emoji !== "custom:emoji-removed"),
    customEmoji: GUEST_LEGEND,
  };

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const doItLine = (state: keyof typeof STORY_DO_ITS) => [
    { ...STORY_DO_ITS[state], startedAt: STORY_NOW - 4 * 60_000 },
  ];

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Call chat",
    component: CallChat,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Empty"><CallChatPlayground messages={[]} /></Story>

<Story asChild name="Populated"><CallChatPlayground messages={THREAD} /></Story>

<Story asChild name="With reactions"><CallChatPlayground messages={REACTED} /></Story>

<Story asChild name="With reactions on a phone" globals={PHONE}>
  <CallChatPlayground messages={REACTED} />
</Story>

<Story asChild name="Guest">
  <CallChatPlayground
    viewer="guest"
    messages={[
      ...THREAD,
      mine("Could someone share the deck with me after?", {
        participantId: "participant-priya",
        kind: "guest",
        memberId: null,
        name: "Priya from Northwind",
      }),
    ]}
  />
</Story>

<Story asChild name="Custom emoji">
  <CallChatPlayground messages={[...THREAD, CUSTOM]} />
</Story>

<Story asChild name="Guest custom emoji">
  <CallChatPlayground viewer="guest" messages={[...THREAD, GUEST_CUSTOM]} />
</Story>

<Story asChild name="Guest unknown custom emoji">
  <CallChatPlayground viewer="guest" messages={[...THREAD, CUSTOM]} />
</Story>

<Story asChild name="Long thread"><CallChatPlayground messages={LONG_THREAD} /></Story>

<Story asChild name="Long thread on a phone" globals={PHONE}>
  <CallChatPlayground messages={LONG_THREAD} />
</Story>

<Story asChild name="Pending">
  <CallChatPlayground messages={[...THREAD, mine("Sending the deck now", { pending: true })]} />
</Story>

<Story asChild name="Failed">
  <CallChatPlayground
    messages={[...THREAD, mine("Here's the annual pricing sheet", { failed: true })]}
  />
</Story>

<Story asChild name="Agent on a request">
  <CallChatPlayground messages={THREAD} systemLines={doItLine("running")} />
</Story>

<Story asChild name="Agent answered a request">
  <CallChatPlayground messages={THREAD} systemLines={doItLine("done")} />
</Story>

<Story asChild name="Agent couldn't finish a request">
  <CallChatPlayground messages={THREAD} systemLines={doItLine("failed")} />
</Story>

<Story asChild name="Agent on a request on a phone" globals={PHONE}>
  <CallChatPlayground messages={THREAD} systemLines={doItLine("running")} />
</Story>

<Story asChild name="Agent answered a request on a phone" globals={PHONE}>
  <CallChatPlayground messages={THREAD} systemLines={doItLine("done")} />
</Story>

<Story asChild name="Disconnected"><CallChatPlayground messages={THREAD} disabled /></Story>

<Story
  asChild
  name="Read-only connected copy"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findAllByRole("article")).not.toHaveLength(0);
    await expect(
      canvas.queryByRole("button", { name: m.common_actions_insert_emoji() }),
    ).toBeNull();
    await expect(canvasElement.querySelector("[contenteditable=true]")).toBeNull();
  }}
>
  <CircleWritableStoryFrame writable={false}>
    <CallChatPlayground messages={THREAD} />
  </CircleWritableStoryFrame>
</Story>

<Story asChild name="Read-only connected copy, empty">
  <CircleWritableStoryFrame writable={false}>
    <CallChatPlayground messages={[]} />
  </CircleWritableStoryFrame>
</Story>

<Story asChild name="Quote no longer matches">
  <CallChatPlayground
    messages={[
      ...THREAD,
      mine("On the record: we ship annual billing Friday", { failed: true, refusedReason: "quote" }),
    ]}
  />
</Story>
