<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { cn } from "@reintersect/ui";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext } from "svelte";
  import {
    READ_ONLY_COMPACT_CONFIG,
    READ_ONLY_RICH_TEXT_CONFIG,
  } from "#svelte/editor/presets/presets.ts";
  import { setMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import MaybeStaticContent from "#svelte/staticRenderer/MaybeStaticContent.svelte";

  interface Props {
    content: JSONContent;
    surface?: "post" | "reply";
    width?: number;
  }

  const { content, surface = "post", width = 640 }: Props = $props();

  const REPLY_SURFACE =
    "rounded-xl border-x bg-muted/50 px-4 py-3 [--thread-edge:color-mix(in_srgb,theme(colors.card.foreground)_15%,transparent)] [--thread-rule:color-mix(in_srgb,theme(colors.card.foreground)_10%,transparent)] [--thread-surface:color-mix(in_srgb,theme(colors.muted.DEFAULT)_50%,theme(colors.background))]";

  setRichContentInteractive(() => false);
  setMentionAdapter({
    search: () => Promise.resolve([]),
    imageResolver: (image) => image ?? undefined,
  });
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: { memberId: "member-story", orgId: "organization-story", userId: "user-story" },
    current: {},
    destroyView: () => undefined,
    materialize: () => ({
      current: undefined,
      details: { type: "complete" },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<div class="bg-background p-6 text-foreground">
  <div
    style:width="{width}px"
    class={cn("max-w-full", surface === "reply" ? REPLY_SURFACE : "px-4 py-3")}
  >
    <MaybeStaticContent
      {content}
      type={surface === "reply" ? "comments" : "posts"}
      config={surface === "reply" ? READ_ONLY_COMPACT_CONFIG : READ_ONLY_RICH_TEXT_CONFIG}
      memoKey={`table-story-${surface}-${JSON.stringify(content)}`}
      class={surface === "reply" ? "text-sm" : "text-base"}
    />
  </div>
</div>
