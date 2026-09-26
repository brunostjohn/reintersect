<script module lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { quoteNode, quoteSourceHash, quoteSourceLabel } from "@reintersect/tiptap/isomorphic";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import Tiptap from "#svelte/editor/Tiptap.svelte";
  import QuoteInteractive from "./QuoteInteractive.svelte";
  import QuoteStatic from "./QuoteStatic.svelte";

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

  const sourceRow = (text: string) => ({
    id: "post-1",
    teamId: "circle-1",
    comments: {
      id: "reply",
      authorId: "member-ada",
      author: {
        id: "member-ada",
        kind: "member" as const,
        member: { id: "member-ada", user: { name: "Ada Lovelace", image: null } },
      },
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
    "reply-missing": { current: undefined, details: COMPLETE },
    "reply-loading": { current: undefined, details: UNKNOWN },
  };
  const SOURCE = { kind: "reply", id: "reply-loaded" } as const;

  const viewFor = (args: unknown) => {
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
    ],
  };

  const { Story } = defineMeta({ title: "Tiptap/Nodes/Quote" });
</script>

<script lang="ts">
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext } from "svelte";
  import { createTiptap } from "#svelte/editor/createTiptap.svelte.ts";
  import { setMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";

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

  const tiptap = createTiptap({ type: "comments", content: editorContent });
</script>

{#snippet quotedBody()}
  <p>{QUOTED_TEXT}</p>
{/snippet}

{#snippet reply(id: string)}
  <QuoteInteractive source={{ kind: "reply", id }} anchor={ANCHOR} children={quotedBody} />
{/snippet}

<Story name="Static">
  <div class="tiptapEditor max-w-xl p-6 text-base">
    <QuoteStatic
      children={quotedBody}
      href={quoteSourceHash(SOURCE)}
      sourceLabel={quoteSourceLabel(SOURCE)}
    />
  </div>
</Story>

<Story name="Interactive loading">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render reply("reply-loading")}</div>
</Story>

<Story name="Interactive loaded">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render reply("reply-loaded")}</div>
</Story>

<Story name="Edited since quoted">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render reply("reply-edited")}</div>
</Story>

<Story name="Source unavailable">
  <div class="tiptapEditor max-w-xl p-6 text-base">{@render reply("reply-missing")}</div>
</Story>

<Story name="Inside the editor">
  <div class="max-w-xl rounded-lg border bg-background p-4 text-foreground">
    <Tiptap controller={tiptap} disableDragHandle />
  </div>
</Story>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }}>
  <div class="tiptapEditor max-w-xl bg-background p-6 text-base text-foreground">
    <QuoteStatic children={quotedBody} />
    {@render reply("reply-loaded")}
    {@render reply("reply-edited")}
  </div>
</Story>
