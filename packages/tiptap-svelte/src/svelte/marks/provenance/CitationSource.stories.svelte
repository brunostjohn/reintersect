<script module lang="ts">
  import type { ReactiveQuery, ReactiveQueryStatus } from "#svelte/adapters/reactiveQuery.ts";
  import type { CitationAuthorData, CitationDataAdapter, CitationSourceData } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
  import CitationSource from "./CitationSource.svelte";

  const QUOTE = "Ship the reply composer on Friday";
  const CREATED_AT = 1_758_000_000_000;

  const AUTHORS = {
    "reply-member": {
      id: "member-ada",
      kind: "member",
      name: "Ada Lovelace",
      imageUrl: undefined,
    },
    "reply-app": {
      id: "app-linear",
      kind: "app",
      name: "Linear sync",
      imageUrl: undefined,
    },
    "reply-agent": {
      id: "reintersect",
      kind: "agent",
      name: m.common_labels_reintersect(),
      imageUrl: undefined,
    },
  } satisfies Record<string, CitationAuthorData>;

  const QUOTE_CONTENT = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: `${QUOTE} once QA signs off.` }] },
    ],
  };

  const citedReply = (
    ref: keyof typeof AUTHORS,
    content: unknown = QUOTE_CONTENT,
  ): CitationSourceData => ({
    href: "/circles/design/conversation/post-1",
    postId: "post-1",
    teamId: "circle-1",
    message: {
      authorId: AUTHORS[ref].id,
      author: AUTHORS[ref],
      content,
      createdAt: CREATED_AT,
      editedAt: null,
    },
  });

  const pendingQuery = (
    status: ReactiveQueryStatus,
    error?: unknown,
  ): ReactiveQuery<CitationSourceData> => ({
    current: undefined,
    status,
    stale: false,
    error,
    details: { source: "static" },
  });

  const queryFor = (ref: string) => {
    if (ref === "reply-loading") return pendingQuery("loading");
    if (ref === "reply-error") return pendingQuery("error", new Error("Source unavailable"));
    if (ref === "reply-empty") return settledQuery(citedReply("reply-member", null));
    if (ref in AUTHORS) return settledQuery(citedReply(ref as keyof typeof AUTHORS));

    return settledQuery<CitationSourceData>(undefined);
  };

  const citationData = (ref: string): CitationDataAdapter => ({
    useCitationSource: () => queryFor(ref),
  });

  const { Story } = defineMeta({
    title: "Tiptap/Marks/Citation Source",
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet source(ref: string, quote: string | null = QUOTE)}
  <div
    class="w-[min(calc(100vw-2rem),470px)] overflow-hidden rounded-xl border border-card-foreground/15 bg-primary-foreground p-1.5 text-primary"
  >
    <CitationSource
      data={citationData(ref)}
      kind="reply"
      {ref}
      {quote}
      onNavigate={() => undefined}
    />
  </div>
{/snippet}

{#snippet themed(ref: string)}
  <div class="grid grid-cols-1 lg:grid-cols-2">
    <div class="bg-background p-8 text-foreground">{@render source(ref)}</div>
    <div class="dark bg-background p-8 text-foreground">{@render source(ref)}</div>
  </div>
{/snippet}

<Story name="Member author">{@render themed("reply-member")}</Story>

<Story name="App author">{@render themed("reply-app")}</Story>

<Story name="Agent author">{@render themed("reply-agent")}</Story>

<Story name="No quoted excerpt">{@render source("reply-member", null)}</Story>

<Story name="Quote no longer matches"
  >{@render source("reply-member", "An earlier version of the reply.")}</Story
>

<Story name="Loading source">{@render themed("reply-loading")}</Story>
<Story name="Source query error">{@render themed("reply-error")}</Story>
<Story name="Source unavailable">{@render themed("reply-missing")}</Story>
<Story name="Source without text">{@render themed("reply-empty")}</Story>
