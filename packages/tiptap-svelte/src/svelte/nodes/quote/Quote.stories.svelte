<script module lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type {
    CallQuoteSourceData,
    CallSummarySourceData,
    CitationAuthorData,
    CitationDataAdapter,
    CitationSourceData,
  } from "#svelte/marks/provenance/types.ts";
  import { m } from "@reintersect/copy/messages";
  import {
    makeCallQuoteNode,
    makeCallSummaryQuoteNode,
    makeVideoQuoteNode,
    quoteNode,
    quoteSourceHash,
  } from "@reintersect/tiptap/isomorphic";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { type ReactiveQuery, settledQuery } from "#svelte/adapters/reactiveQuery.ts";
  import Tiptap from "#svelte/editor/Tiptap.svelte";
  import QuoteCall from "./QuoteCall.svelte";
  import QuoteCallMessage from "./QuoteCallMessage.svelte";
  import QuoteCallSummary from "./QuoteCallSummary.svelte";
  import QuoteInteractive from "./QuoteInteractive.svelte";
  import QuoteStatic from "./QuoteStatic.svelte";
  import QuoteVideo from "./QuoteVideo.svelte";

  const QUOTED_TEXT = "Ship the reply composer on Friday";
  const ANCHOR = { exact: QUOTED_TEXT, prefix: "", suffix: " once QA signs off.", start: 0 };
  const paragraph = (text: string): JSONContent => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  });

  const sourceContent = (text: string): JSONContent => ({
    type: "doc",
    content: [paragraph(text)],
  });

  const MEMBER_AUTHOR: CitationAuthorData = {
    id: "member-ada",
    kind: "member",
    name: "Ada Lovelace",
    imageUrl: undefined,
  };
  const AGENT_AUTHOR: CitationAuthorData = {
    id: "reintersect",
    kind: "agent",
    name: m.common_labels_reintersect(),
    imageUrl: undefined,
  };
  const EXTERNAL_AUTHOR: CitationAuthorData = {
    id: "actor-aaron",
    kind: "external",
    name: "Aaron Boodman",
    imageUrl: undefined,
  };

  const citedReply = (text: string, author = MEMBER_AUTHOR): CitationSourceData => ({
    href: "/circles/design/conversation/post-1",
    message: {
      authorId: author.id,
      author,
      content: sourceContent(text),
      createdAt: 1_758_000_000_000,
      editedAt: null,
    },
  });

  const LOADING: ReactiveQuery<CitationSourceData> = {
    current: undefined,
    status: "loading",
    stale: false,
    error: undefined,
    details: { source: "static" },
  };

  const SOURCE_ERROR: ReactiveQuery<CitationSourceData> = {
    current: undefined,
    status: "error",
    stale: false,
    error: new Error("Unavailable"),
    details: { source: "static" },
  };

  const SOURCE_QUERIES: Record<string, ReactiveQuery<CitationSourceData>> = {
    "reply-loaded": settledQuery(citedReply(`${QUOTED_TEXT} once QA signs off.`)),
    "reply-edited": settledQuery(citedReply("We moved the composer launch to next week.")),
    "reply-agent": settledQuery(citedReply(`${QUOTED_TEXT} once QA signs off.`, AGENT_AUTHOR)),
    "reply-external": settledQuery(
      citedReply(`${QUOTED_TEXT} once QA signs off.`, EXTERNAL_AUTHOR),
    ),
    "reply-missing": settledQuery(),
    "reply-loading": LOADING,
    "reply-error": SOURCE_ERROR,
  };

  const CALL_LOADING: ReactiveQuery<CallQuoteSourceData> = {
    current: undefined,
    status: "loading",
    stale: false,
    error: undefined,
    details: { source: "static" },
  };

  const CALL_QUERIES: Record<string, ReactiveQuery<CallQuoteSourceData>> = {
    "call-1": settledQuery({
      href: "/circles/design/conversation/post-1/call/call-1/summary?source=citation&segment=12",
    }),
    "call-loading": CALL_LOADING,
    "call-private": settledQuery(),
  };

  const SUMMARY_LINE = "Northwind holds $18 a seat if the pilot starts in October.";

  const SUMMARY_LOADING: ReactiveQuery<CallSummarySourceData> = {
    current: undefined,
    status: "loading",
    stale: false,
    error: undefined,
    details: { source: "static" },
  };

  const callSummary = (title: string | undefined, summaryText: string) =>
    settledQuery<CallSummarySourceData>({
      title,
      href: "/circles/launch/conversation/post/call/call-1/summary",
      summary: {
        headline: "Pricing held for the pilot",
        topics: [{ title: "Pricing", items: [{ _tag: "agreement", text: summaryText }] }],
      },
    });

  const SUMMARY_QUERIES: Record<string, ReactiveQuery<CallSummarySourceData>> = {
    "call-1": callSummary("Pricing with Northwind", SUMMARY_LINE),
    "call-untitled": callSummary(undefined, SUMMARY_LINE),
    "call-regenerated": callSummary(
      "Pricing with Northwind",
      "Northwind holds $20 a seat from January.",
    ),
    "call-loading": SUMMARY_LOADING,
    "call-private": settledQuery(),
  };

  const citationData: CitationDataAdapter = {
    useCitationSource: (args) => SOURCE_QUERIES[args().ref] ?? LOADING,
    useCallQuoteSource: (args) => CALL_QUERIES[args().id] ?? CALL_LOADING,
    useCallSummarySource: (args) => SUMMARY_QUERIES[args().id] ?? SUMMARY_LOADING,
  };
  const guestCitationData: CitationDataAdapter = {
    useCitationSource: citationData.useCitationSource,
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
  const CALL_MESSAGE_HREF = quoteSourceHash(CALL_MESSAGE_SOURCE);
  const SUMMARY_LINES = [SUMMARY_LINE] as const;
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
  import { setContext } from "svelte";
  import { createTiptap } from "#svelte/editor/createTiptap.svelte.ts";
  import { setCitationDataAdapter } from "#svelte/marks/provenance/citationAdapter.ts";
  import { NO_VIDEO_DATA, setVideoAdapter } from "#svelte/nodes/video/adapter.ts";

  let seeks = $state<ReadonlyArray<string>>([]);

  setCitationDataAdapter(citationData);

  setContext(VIDEO_PLAYER_REGISTRY_KEY, {
    has: (assetId: string) => assetId === VIDEO_SOURCE.id,
    seekTo: (assetId: string, ms: number) => {
      seeks = [...seeks, `Seeked ${assetId} to ${ms} ms`];
      return true;
    },
  });
  setVideoAdapter({
    useAsset: () => NO_VIDEO_DATA,
    usePlayback: () => NO_VIDEO_DATA,
    posterSources: () => [],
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
    useCallSummarySource={linked ? citationData.useCallSummarySource : undefined}
    lines={SUMMARY_LINES}
    children={summaryBody}
  />
{/snippet}

{#snippet reply(id: string)}
  <QuoteInteractive
    data={citationData}
    source={{ kind: "reply", id }}
    anchor={ANCHOR}
    children={quotedBody}
  />
{/snippet}

{#snippet staticReply(id: string)}
  <QuoteInteractive
    data={citationData}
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

<Story name="Interactive loaded from an external author">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render reply("reply-external")}</div>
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
    <QuoteCall source={CALL_SOURCE} data={citationData}>{@render callBody(ONE_SPEAKER)}</QuoteCall>
  </div>
</Story>

<Story name="Call, three speakers">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCall source={{ ...CALL_SOURCE, toSeq: 14 }} data={citationData}>
      {@render callBody(THREE_SPEAKERS)}
    </QuoteCall>
  </div>
</Story>

<Story name="Call, trimmed">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCall
      source={{ ...CALL_SOURCE, fromSeq: 13, toSeq: 14, startMs: 876_000 }}
      data={citationData}
    >
      {@render callBody(TRIMMED)}
    </QuoteCall>
  </div>
</Story>

<Story name="Call, still loading">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCall source={{ ...CALL_SOURCE, id: "call-loading" }} data={citationData}>
      {@render callBody(ONE_SPEAKER)}
    </QuoteCall>
  </div>
</Story>

<Story name="Call, no access">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCall source={{ ...CALL_SOURCE, id: "call-private" }} data={citationData}>
      {@render callBody(ONE_SPEAKER)}
    </QuoteCall>
  </div>
</Story>

<Story name="Call, for a guest">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCall source={{ ...CALL_SOURCE, toSeq: 14 }} data={guestCitationData}>
      {@render callBody(THREE_SPEAKERS)}
    </QuoteCall>
  </div>
</Story>

<Story name="Call, time unknown">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCall source={{ ...CALL_SOURCE, spokenAt: null }} data={citationData}>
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
    <QuoteCallMessage
      source={CALL_MESSAGE_SOURCE}
      href={CALL_MESSAGE_HREF}
      children={callMessageBody}
    />
  </div>
</Story>

<Story name="Call chat message, for a guest">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteCallMessage source={CALL_MESSAGE_SOURCE} children={callMessageBody} />
  </div>
</Story>

<Story name="Call chat message, long author">
  <div class="tiptapEditor max-w-sm p-6 text-base">
    <QuoteCallMessage
      source={{ ...CALL_MESSAGE_SOURCE, authorName: LONG_AUTHOR }}
      href={CALL_MESSAGE_HREF}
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
    <QuoteCall source={CALL_SOURCE} data={citationData}>{@render callBody(ONE_SPEAKER)}</QuoteCall>
    <QuoteCallMessage
      source={CALL_MESSAGE_SOURCE}
      href={CALL_MESSAGE_HREF}
      children={callMessageBody}
    />
    {@render summaryQuote("call-1")}
  </div>
</Story>
