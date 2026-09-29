<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext, untrack } from "svelte";
  import { READ_ONLY_COMPACT_CONFIG } from "#svelte/editor/presets/presets.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import MaybeStaticContent from "#svelte/staticRenderer/MaybeStaticContent.svelte";
  import AgentBlockStoryBody from "./AgentBlockStoryBody.svelte";
  import { setAgentBlockAdapter } from "./adapter.ts";

  interface Props {
    content: JSONContent;
    live?: boolean;
    adapter?: boolean;
  }

  const { content, live = true, adapter = false }: Props = $props();

  setRichContentInteractive(() => live);
  if (untrack(() => adapter)) {
    setAgentBlockAdapter({
      Run: AgentBlockStoryBody,
      Decision: AgentBlockStoryBody,
      Chat: AgentBlockStoryBody,
    });
  }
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

<div
  class="w-[560px] max-w-full bg-muted/50 p-4 text-foreground [--thread-edge:color-mix(in_srgb,theme(colors.card.foreground)_15%,transparent)] [--thread-surface:color-mix(in_srgb,theme(colors.muted.DEFAULT)_50%,theme(colors.background))]"
>
  <MaybeStaticContent
    {content}
    type="comments"
    config={READ_ONLY_COMPACT_CONFIG}
    memoKey={`agent-block-story-${JSON.stringify(content)}`}
    class="text-sm"
  />
</div>
