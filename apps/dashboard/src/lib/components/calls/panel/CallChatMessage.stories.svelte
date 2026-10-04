<script module lang="ts">
  import type { CallChatMessage as Message } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import { STORY_CHAT, STORY_NOW, storyChatBody } from "$lib/components/calls/stories/fixtures";
  import CircleWritableStoryFrame from "$lib/components/connect/CircleWritableStoryFrame.svelte";
  import CallChatMessage from "./CallChatMessage.svelte";
  import CallChatPlayground from "./CallChatPlayground.svelte";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const REACTED = STORY_CHAT.map((message, index) => ({
    ...message,
    reactions:
      index === 1
        ? [
            { emoji: "👍", count: 2, identities: ["member:self", "guest:visitor"] },
            { emoji: "🎉", count: 1, identities: ["member:story-2"] },
          ]
        : [],
  }));
  const LONG_WORDS: readonly Message[] = [
    ...REACTED,
    {
      id: "chat-long-words",
      participantId: "participant-alan",
      kind: "member",
      memberId: "story-2",
      name: "Alan Turing",
      image: null,
      imageTransformedAt: null,
      body: storyChatBody(
        "Numbers are in https://docs.example.com/spreadsheets/q2-revenue-by-plan-annual-against-monthly-with-the-northwind-expansion",
      ),
      createdAt: STORY_NOW - 60_000,
      reactions: [
        { emoji: "🙏", count: 1, identities: ["member:self"] },
        {
          emoji: "👀",
          count: 3,
          identities: ["member:story-1", "guest:visitor", "member:story-2"],
        },
        { emoji: "🔥", count: 1, identities: ["member:story-1"] },
        { emoji: "💯", count: 2, identities: ["guest:visitor", "member:story-2"] },
        { emoji: "✅", count: 1, identities: ["member:story-1"] },
      ],
    },
  ];

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Call chat message",
    component: CallChatMessage,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Member">
  <CallChatPlayground messages={REACTED} />
</Story>

<Story asChild name="Member on a phone" globals={PHONE}>
  <CallChatPlayground messages={REACTED} />
</Story>

<Story asChild name="Long words and many reactions on a phone" globals={PHONE}>
  <CallChatPlayground messages={LONG_WORDS} />
</Story>

<Story
  asChild
  name="Member in a read-only connected copy"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findAllByRole("article")).not.toHaveLength(0);
    await expect(
      canvas.queryAllByRole("button", { name: m.common_actions_add_reaction() }),
    ).toHaveLength(0);
    await expect(canvas.queryAllByRole("button", { pressed: true })).toHaveLength(0);
  }}
>
  <CircleWritableStoryFrame writable={false}>
    <CallChatPlayground messages={REACTED} />
  </CircleWritableStoryFrame>
</Story>

<Story asChild name="Guest">
  <CallChatPlayground viewer="guest" messages={REACTED} />
</Story>

<Story asChild name="Guest on a phone" globals={PHONE}>
  <CallChatPlayground viewer="guest" messages={REACTED} />
</Story>

<Story asChild name="Empty on a phone" globals={PHONE}>
  <CallChatPlayground messages={[]} />
</Story>
