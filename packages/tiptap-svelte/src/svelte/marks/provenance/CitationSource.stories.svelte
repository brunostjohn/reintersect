<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CitationSource from "./CitationSource.svelte";

  const QUOTE = "Ship the reply composer on Friday";
  const CREATED_AT = 1_758_000_000_000;

  const AUTHORS = {
    "reply-member": {
      id: "member-ada",
      kind: "member" as const,
      member: { id: "member-ada", user: { name: "Ada Lovelace", image: null } },
    },
    "reply-app": {
      id: "app-linear",
      kind: "app" as const,
      appStream: { id: "stream-linear", name: "Linear sync" },
    },
    "reply-agent": { id: "reintersect", kind: "agent" as const, member: null },
  };

  const replyRow = (ref: keyof typeof AUTHORS) => ({
    id: "post-1",
    teamId: "circle-1",
    team: { slug: "design" },
    comments: {
      id: ref,
      authorId: AUTHORS[ref].id,
      author: AUTHORS[ref],
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: `${QUOTE} once QA signs off.` }] },
        ],
      },
      createdAt: CREATED_AT,
      editedAt: null,
      repliesToId: null,
    },
  });

  const viewFor = (args: unknown) => {
    const ref = (args as { ref?: string } | undefined)?.ref;

    if (ref === "reply-empty")
      return {
        ...replyRow("reply-member"),
        comments: { ...replyRow("reply-member").comments, content: null },
      };
    if (ref !== undefined && ref in AUTHORS) return replyRow(ref as keyof typeof AUTHORS);

    return undefined;
  };

  const { Story } = defineMeta({
    title: "Tiptap/Marks/Citation Source",
    parameters: { layout: "fullscreen" },
  });
</script>

<script lang="ts">
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext } from "svelte";
  import { setMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: { memberId: "member-story", orgId: "organization-story", userId: "user-story" },
    current: {},
    destroyView: () => undefined,
    materialize: (_query: unknown, _refetch: unknown, _options: unknown, args: unknown) => ({
      get current() {
        return viewFor(args);
      },
      get details() {
        const ref = (args as { ref?: string } | undefined)?.ref;
        if (ref === "reply-loading") return { type: "unknown" };
        if (ref === "reply-error") return { type: "error", error: new Error("Source unavailable") };
        return { type: "complete" };
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
  setMentionAdapter({
    search: () => Promise.resolve([]),
    imageResolver: (image) => image ?? undefined,
  });
</script>

{#snippet source(ref: string, quote: string | null = QUOTE)}
  <div
    class="w-[min(calc(100vw-2rem),470px)] overflow-hidden rounded-xl border border-card-foreground/15 bg-primary-foreground p-1.5 text-primary"
  >
    <CitationSource kind="reply" {ref} {quote} onNavigate={() => undefined} />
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
