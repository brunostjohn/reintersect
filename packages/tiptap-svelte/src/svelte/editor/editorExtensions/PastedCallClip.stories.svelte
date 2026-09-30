<script module lang="ts">
  import type { CallClip, CallClipIdentity } from "@reintersect/tiptap/isomorphic";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PastedCallClipStoryHarness from "./PastedCallClipStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/References/Pasted from a call recap",
    component: PastedCallClipStoryHarness,
    parameters: {
      docs: {
        description: {
          component:
            "What lands in a composer after copying from a call recap. Transcript words become a call quote, chat words a call chat quote, and a summary item a call summary quote. Recap text with no item to point at becomes a quote beside a call chip anchored to the recap. Someone who can't open the call's circle gets the words and a plain link instead.",
        },
      },
    },
  });

  const RECAP =
    "https://app.reintersect.com/circles/product/conversation/post_1/call/call_1/summary";

  const identity: CallClipIdentity = {
    origin: "https://app.reintersect.com",
    callId: "call_1",
    postId: "post_1",
    teamSlug: "product",
    title: "Pricing review",
    timelineOriginMs: 1_790_000_000_000,
  };

  const transcript: CallClip = {
    source: { _tag: "app", url: RECAP },
    title: "Pricing review",
    body: {
      _tag: "transcript",
      fromSeq: 12,
      toSeq: 13,
      startMs: 872_000,
      spokenAt: 1_790_000_872_000,
      turns: [
        {
          name: "Ada Lovelace",
          text: "We hold eighteen dollars a seat if the pilot starts in October.",
        },
        { name: "Sam Okafor", text: "Then October it is." },
      ],
    },
    text: "We hold eighteen dollars a seat if the pilot starts in October. Then October it is.",
  };

  const chat: CallClip = {
    source: { _tag: "app", url: RECAP },
    title: "Pricing review",
    body: {
      _tag: "chat",
      messageId: "msg_1",
      authorName: "Grace Hopper",
      sentAt: 1_790_000_900_000,
      anchor: {
        exact: "the SOC 2 report is ready",
        prefix: "Heads up, ",
        suffix: ".\n",
        start: 10,
      },
    },
    text: "the SOC 2 report is ready",
  };

  const summaryItem: CallClip = {
    source: { _tag: "app", url: RECAP },
    title: "Pricing review",
    body: {
      _tag: "summary",
      target: { _tag: "item", topic: 0, item: 0 },
      lines: ["Northwind holds $18 a seat if the pilot starts in October"],
    },
    text: "Northwind holds $18 a seat if the pilot starts in October",
  };

  const recapText: CallClip = {
    source: { _tag: "app", url: RECAP },
    title: "Pricing review",
    body: { _tag: "text", anchor: null },
    text: "Northwind holds $18 a seat if the pilot starts in October.",
  };
</script>

<Story name="From the transcript" args={{ clip: transcript, identity, access: true }} />

<Story name="From the chat" args={{ clip: chat, identity, access: true }} />

<Story name="From a summary item" args={{ clip: summaryItem, identity, access: true }} />

<Story name="From unanchored recap text" args={{ clip: recapText, identity, access: true }} />

<Story
  name="Transcript into a composer without quotes"
  args={{ clip: transcript, identity, access: true, quotes: false }}
/>

<Story name="Without access" args={{ clip: transcript, identity, access: false }} />

<Story
  name="Light mode"
  parameters={{ darkMode: { current: "light" } }}
  args={{ clip: recapText, identity, access: true }}
/>
