<script lang="ts">
  import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
  import type { ResolvedCallShare } from "@reintersect/tiptap-svelte";
  import {
    setExternalReferenceAdapter,
    setRichContentInteractive,
  } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import {
    STORY_COMPLETE,
    STORY_UNKNOWN,
    STORY_ZERO_SESSION,
  } from "$lib/components/zero/storyZero";
  import AgentMarkdown from "./AgentMarkdown.svelte";

  interface Props {
    content: string;
    shareOpens?: boolean;
  }

  const { content, shareOpens = true }: Props = $props();

  const RECAP =
    "https://app.reintersect.com/circles/product/conversation/post_1/call/call_1/summary";
  const STARTED_AT = Date.parse("2026-09-24T09:00:00.000Z");

  const callDetails = (url: string) =>
    ({
      provider: "reintersect",
      kind: "call",
      access: "full",
      identifier: "call_1",
      url,
      title: "Pricing review",
      description: null,
      postId: "post_1",
      circleId: "circle_1",
    }) as const satisfies ExternalReferenceDetails;

  const ROWS: Readonly<Record<string, unknown>> = {
    "calls.reference": {
      id: "call_1",
      postId: "post_1",
      teamId: "circle_1",
      status: "ended",
      title: "Pricing review",
      startedAt: STARTED_AT,
      scheduledFor: null,
      durationSeconds: 1860,
      transcriptVersion: 1,
      summaryTranscriptVersion: 1,
      summary: { headline: "Northwind holds $18 a seat if the pilot starts in October" },
      liveHeadline: null,
      post: { id: "post_1", title: null },
      team: { emoji: "✨", name: "Product", slug: "product" },
    },
    "callRecap.transcriptSegment": { id: "segment_12", seq: 12, startMs: 872_000, endMs: 876_500 },
  };

  setIsPhoneContext();
  setRichContentInteractive(() => true);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: {},
    destroyView: () => undefined,
    // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize boundary
    materialize: (
      _query: unknown,
      _refetch: unknown,
      _options: unknown,
      _args: unknown,
      queryName?: string,
    ) => ({
      get current() {
        return queryName === undefined ? undefined : ROWS[queryName];
      },
      get details() {
        return queryName !== undefined && queryName in ROWS ? STORY_COMPLETE : STORY_UNKNOWN;
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
  setExternalReferenceAdapter({
    resolve: (target) => Promise.resolve(callDetails(target.url ?? RECAP)),
    resolveCallShare: (): Promise<ResolvedCallShare> =>
      shareOpens
        ? Promise.resolve({
            details: callDetails(`${RECAP}?segment=12`),
            timelineOriginMs: STARTED_AT,
          })
        : Promise.reject(new Error("This recap link isn't one you can open here")),
    shareOrigins: [],
    settingsHref: () => undefined,
    accountSettingsHref: () => undefined,
    scopeKey: () => "workspace-story",
  });

  const queryClient = new QueryClient();
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <main class="min-h-screen bg-background p-6 text-foreground">
      <div class="mx-auto max-w-2xl">
        <AgentMarkdown {content} />
      </div>
    </main>
  </Tooltip.Provider>
</QueryClientProvider>
