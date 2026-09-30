<script module lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import {
    makeCallQuoteNode,
    makeCallSummaryQuoteNode,
    makeVideoQuoteNode,
    quoteNode,
  } from "@reintersect/tiptap/isomorphic";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import Tiptap from "#svelte/editor/Tiptap.svelte";
  import QuoteCall from "./QuoteCall.svelte";
  import QuoteCallMessage from "./QuoteCallMessage.svelte";
  import QuoteCallSummary from "./QuoteCallSummary.svelte";
  import QuoteInteractive from "./QuoteInteractive.svelte";
  import QuoteStatic from "./QuoteStatic.svelte";
  import QuoteVideo from "./QuoteVideo.svelte";

  const QUOTED_TEXT = "Ship the reply composer on Friday";
  const ANCHOR = { exact: QUOTED_TEXT, prefix: "", suffix: " once QA signs off.", start: 0 };
  const COMPLETE = { type: "complete" };
  const UNKNOWN = { type: "unknown" };

  const paragraph = (text: string): JSONContent => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  });

  const sourceContent = (text: string): JSONContent => ({
    type: "doc",
    content: [paragraph(text)],
  });

  const MEMBER_AUTHOR = {
    id: "member-ada",
    kind: "member" as const,
    member: { id: "member-ada", user: { name: "Ada Lovelace", image: null } },
  };
  const AGENT_AUTHOR = { id: "reintersect", kind: "agent" as const, member: null };

  const sourceRow = (
    text: string,
    author: typeof MEMBER_AUTHOR | typeof AGENT_AUTHOR = MEMBER_AUTHOR,
  ) => ({
    id: "post-1",
    teamId: "circle-1",
    team: { slug: "design" },
    comments: {
      id: "reply",
      authorId: author.id,
      author,
      content: sourceContent(text),
      createdAt: 1_758_000_000_000,
      editedAt: null,
      repliesToId: null,
    },
  });

  const SOURCE_VIEWS: Record<string, { current: unknown; details: unknown }> = {
    "reply-loaded": {
      current: sourceRow(`${QUOTED_TEXT} once QA signs off.`),
      details: COMPLETE,
    },
    "reply-edited": {
      current: sourceRow("We moved the composer launch to next week."),
      details: COMPLETE,
    },
    "reply-agent": {
      current: sourceRow(`${QUOTED_TEXT} once QA signs off.`, AGENT_AUTHOR),
      details: COMPLETE,
    },
    "reply-missing": { current: undefined, details: COMPLETE },
    "reply-loading": { current: undefined, details: UNKNOWN },
    "reply-error": {
      current: undefined,
      details: { type: "error", error: new Error("Unavailable") },
    },
  };
  const VIDEO_QUOTED_TEXT = "We lose most people on the second screen, before they invite anyone.";
  const VIDEO_SOURCE = {
    kind: "video",
    id: "upload-mounted",
    timeMs: 83_000,
    label: "Onboarding walkthrough",
  } as const;
  const CALL_SOURCE = {
    kind: "call",
    id: "call-1",
    postId: "post-1",
    fromSeq: 12,
    toSeq: 12,
    startMs: 872_000,
    spokenAt: 1_790_000_872_000,
  } as const;
  const CALL_MESSAGE_TEXT = "no launch before the audit";
  const CALL_MESSAGE_SOURCE = {
    kind: "callMessage",
    id: "message-1",
    callId: "call-1",
    postId: "post-1",
    teamSlug: "design",
    authorName: "Grace Hopper",
    sentAt: 1_790_000_872_000,
  } as const;
  const SUMMARY_LINES = ["Northwind holds $18 a seat if the pilot starts in October."] as const;
  const CALL_SUMMARY_SOURCE = {
    kind: "callSummary",
    id: "call-1",
    postId: "post-1",
    teamSlug: "design",
    target: { _tag: "item", topic: 0, item: 0 },
  } as const;
  const LONG_AUTHOR = "Maximiliane Konstantinopoulou-Vandersteenhoven";
  const ONE_SPEAKER = [
    { name: "Bruno St John", text: "So we agree: no launch before the audit." },
  ] as const;
  const THREE_SPEAKERS = [
    { name: "Bruno St John", text: "So we agree: no launch before the audit." },
    { name: "Fabia Castro", text: "Agreed. I'll book the auditor this week." },
    { name: "Grace Hopper", text: "Send me the scope and I'll confirm the dates by Friday." },
  ] as const;
  const TRIMMED = [
    { name: "Fabia Castro", text: "book the auditor this week" },
    { name: "Grace Hopper", text: "Send me the scope" },
  ] as const;
  const VIDEO_PLAYER_REGISTRY_KEY = Symbol.for("@reintersect/tiptap/video-player-registry");

  const callRow = (title: string | null, summaryText: string) => ({
    id: "call-1",
    postId: "post-1",
    title,
    team: { slug: "design" },
    summary: {
      headline: "Pricing held for the pilot",
      topics: [{ title: "Pricing", items: [{ _tag: "agreement", text: summaryText }] }],
    },
  });

  const CALL_VIEWS: Record<string, { current: unknown; details: unknown }> = {
    "call-1": { current: callRow("Pricing with Northwind", SUMMARY_LINES[0]), details: COMPLETE },
    "call-untitled": { current: callRow(null, SUMMARY_LINES[0]), details: COMPLETE },
    "call-regenerated": {
      current: callRow("Pricing with Northwind", "Northwind holds $20 a seat from January."),
      details: COMPLETE,
    },
    "call-loading": { current: undefined, details: UNKNOWN },
    "call-private": { current: undefined, details: COMPLETE },
  };

  const viewFor = (args: unknown) => {
    const callId = (args as { callId?: string } | undefined)?.callId;

    if (callId !== undefined) return CALL_VIEWS[callId] ?? { current: undefined, details: UNKNOWN };

    const ref = (args as { ref?: string } | undefined)?.ref;

    if (ref === undefined) return { current: { slug: "design" }, details: COMPLETE };

    return SOURCE_VIEWS[ref] ?? { current: undefined, details: UNKNOWN };
  };

  const editorContent: JSONContent = {
    type: "doc",
    content: [
      quoteNode({
        source: { kind: "reply", id: "reply-loaded" },
        anchor: ANCHOR,
        content: [paragraph(QUOTED_TEXT)],
      }),
      paragraph("Agreed, I'll take the QA pass."),
      makeVideoQuoteNode({
        assetId: VIDEO_SOURCE.id,
        timeMs: VIDEO_SOURCE.timeMs,
        label: VIDEO_SOURCE.label,
        text: VIDEO_QUOTED_TEXT,
      }),
      paragraph("This is the drop-off we saw in the funnel."),
      makeCallQuoteNode({
        source: { ...CALL_SOURCE, toSeq: 14 },
        turns: THREE_SPEAKERS,
      }),
      paragraph("Putting this on the record for the launch review."),
      quoteNode({
        source: CALL_MESSAGE_SOURCE,
        anchor: { exact: CALL_MESSAGE_TEXT, prefix: "So ", suffix: ".", start: 3 },
        content: [paragraph(CALL_MESSAGE_TEXT)],
      }),
      paragraph("Grace said it in the chat too."),
      makeCallSummaryQuoteNode({ source: CALL_SUMMARY_SOURCE, lines: SUMMARY_LINES }),
      paragraph("That is the number we take to the board."),
    ],
  };

  const { Story } = defineMeta({ title: "Tiptap/Nodes/Quote" });
</script>

<script lang="ts">
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext } from "svelte";
  import { createTiptap } from "#svelte/editor/createTiptap.svelte.ts";
  import { setMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";
  import { setVideoAdapter } from "#svelte/nodes/video/adapter.ts";

  let seeks = $state<ReadonlyArray<string>>([]);

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: { memberId: "member-story", orgId: "organization-story", userId: "user-story" },
    current: {},
    destroyView: () => undefined,
    materialize: (_query: unknown, _refetch: unknown, _options: unknown, args: unknown) => ({
      get current() {
        return viewFor(args).current;
      },
      get details() {
        return viewFor(args).details;
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
  setMentionAdapter({
    search: () => Promise.resolve([]),
    imageResolver: (image) => image ?? undefined,
  });

  setContext(VIDEO_PLAYER_REGISTRY_KEY, {
    has: (assetId: string) => assetId === VIDEO_SOURCE.id,
    seekTo: (assetId: string, ms: number) => {
      seeks = [...seeks, `Seeked ${assetId} to ${ms} ms`];
      return true;
    },
  });
  setVideoAdapter({
    playbackQueryOptions: (fileUploadId) => ({
      queryKey: ["story-video-playback", fileUploadId],
      enabled: false,
    }),
    transcriptQueryOptions: (fileUploadId) => ({
      queryKey: ["story-video-transcript", fileUploadId],
      enabled: false,
    }),
    imageResolver: () => undefined,
    openMoment: () => Promise.resolve("navigated"),
    onOutcome: () => undefined,
  });

  const tiptap = createTiptap({ type: "comments", content: editorContent });
</script>

{#snippet quotedBody()}
  <p>{QUOTED_TEXT}</p>
{/snippet}

{#snippet videoBody()}
  <p>{VIDEO_QUOTED_TEXT}</p>
{/snippet}

{#snippet seekLog()}
  <ol class="mt-3 font-mono text-xs text-muted-foreground">
    {#each seeks as entry, index (index)}
      <li>{entry}</li>
    {/each}
  </ol>
{/snippet}

{#snippet callBody(turns: ReadonlyArray<{ name: string; text: string }>)}
  {#each turns as turn (turn.name)}
    <p><strong>{turn.name}</strong>: {turn.text}</p>
  {/each}
{/snippet}

{#snippet callMessageBody()}
  <p>{CALL_MESSAGE_TEXT}</p>
{/snippet}

{#snippet summaryBody()}
  {#each SUMMARY_LINES as line (line)}
    <p>{line}</p>
  {/each}
{/snippet}

{#snippet summaryQuote(id: string, linked = true)}
  <QuoteCallSummary
    source={{ ...CALL_SUMMARY_SOURCE, id }}
    {linked}
    lines={SUMMARY_LINES}
    children={summaryBody}
  />
{/snippet}

{#snippet reply(id: string)}
  <QuoteInteractive source={{ kind: "reply", id }} anchor={ANCHOR} children={quotedBody} />
{/snippet}

{#snippet staticReply(id: string)}
  <QuoteInteractive
    source={{ kind: "reply", id }}
    anchor={ANCHOR}
    interactive={false}
    children={quotedBody}
  />
{/snippet}

<Story name="Interactive loading">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render reply("reply-loading")}</div>
</Story>

<Story name="Static loading">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render staticReply("reply-loading")}</div>
</Story>

<Story name="Static loaded">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render staticReply("reply-loaded")}</div>
</Story>

<Story name="Source error">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render reply("reply-error")}</div>
</Story>

<Story name="Interactive loaded">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render reply("reply-loaded")}</div>
</Story>

<Story name="Agent author">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render reply("reply-agent")}</div>
</Story>

<Story name="Edited since quoted">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render reply("reply-edited")}</div>
</Story>

<Story name="Source unavailable">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render reply("reply-missing")}</div>
</Story>

<Story name="Video moment">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteVideo source={VIDEO_SOURCE} interactive children={videoBody} />
    {@render seekLog()}
  </div>
</Story>

<Story name="Video moment static">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteVideo source={VIDEO_SOURCE} interactive={false} children={videoBody} />
  </div>
</Story>

<Story name="Call, one speaker">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCall source={CALL_SOURCE} linked>{@render callBody(ONE_SPEAKER)}</QuoteCall>
  </div>
</Story>

<Story name="Call, three speakers">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCall source={{ ...CALL_SOURCE, toSeq: 14 }} linked>
      {@render callBody(THREE_SPEAKERS)}
    </QuoteCall>
  </div>
</Story>

<Story name="Call, trimmed">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCall source={{ ...CALL_SOURCE, fromSeq: 13, toSeq: 14, startMs: 876_000 }} linked>
      {@render callBody(TRIMMED)}
    </QuoteCall>
  </div>
</Story>

<Story name="Call, still loading">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCall source={{ ...CALL_SOURCE, id: "call-loading" }} linked>
      {@render callBody(ONE_SPEAKER)}
    </QuoteCall>
  </div>
</Story>

<Story name="Call, no access">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCall source={{ ...CALL_SOURCE, id: "call-private" }} linked>
      {@render callBody(ONE_SPEAKER)}
    </QuoteCall>
  </div>
</Story>

<Story name="Call, for a guest">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCall source={{ ...CALL_SOURCE, toSeq: 14 }} linked={false}>
      {@render callBody(THREE_SPEAKERS)}
    </QuoteCall>
  </div>
</Story>

<Story name="Call, time unknown">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCall source={{ ...CALL_SOURCE, spokenAt: null }} linked>
      {@render callBody(ONE_SPEAKER)}
    </QuoteCall>
  </div>
</Story>

<Story name="Call summary">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render summaryQuote("call-1")}</div>
</Story>

<Story name="Call summary, untitled call">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render summaryQuote("call-untitled")}</div>
</Story>

<Story name="Call summary, updated since quoted">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render summaryQuote("call-regenerated")}</div>
</Story>

<Story name="Call summary, still loading">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render summaryQuote("call-loading")}</div>
</Story>

<Story name="Call summary, no access">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render summaryQuote("call-private")}</div>
</Story>

<Story name="Call summary, static">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render summaryQuote("call-1", false)}</div>
</Story>

<Story name="Call chat message">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCallMessage source={CALL_MESSAGE_SOURCE} linked children={callMessageBody} />
  </div>
</Story>

<Story name="Call chat message, for a guest">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCallMessage source={CALL_MESSAGE_SOURCE} linked={false} children={callMessageBody} />
  </div>
</Story>

<Story name="Call chat message, long author">
  <div class="tiptapEditor max-w-sm p-6 text-base">
    <QuoteCallMessage
      source={{ ...CALL_MESSAGE_SOURCE, authorName: LONG_AUTHOR }}
      linked
      children={callMessageBody}
    />
  </div>
</Story>

<Story name="Inside the editor">
  <div class="max-w-xl rounded-lg border bg-background p-4 text-foreground">
    <Tiptap controller={tiptap} disableDragHandle />
    {@render seekLog()}
  </div>
</Story>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }}>
  <div class="tiptapEditor max-w-xl bg-background p-6 text-base text-foreground">
    <QuoteStatic children={quotedBody} />
    {@render reply("reply-loaded")}
    {@render reply("reply-agent")}
    {@render reply("reply-edited")}
    <QuoteVideo source={VIDEO_SOURCE} interactive children={videoBody} />
    <QuoteCall source={CALL_SOURCE} linked>{@render callBody(ONE_SPEAKER)}</QuoteCall>
    <QuoteCallMessage source={CALL_MESSAGE_SOURCE} linked children={callMessageBody} />
    {@render summaryQuote("call-1")}
  </div>
</Story>
