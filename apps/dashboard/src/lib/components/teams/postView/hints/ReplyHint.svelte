<script module lang="ts">
  import type { PostReplyHintCitation } from "@reintersect/effect/schema";
  import { PostReplyHintCitationsSchema } from "@reintersect/effect/schema";
  import { Schema } from "effect";

  const CITATION_ROW = "group flex items-start gap-2.5 rounded-md px-2 py-1.5 text-left";
  const CITATION_LINK =
    "transition-colors duration-150 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const decodeCitations = Schema.decodeUnknownOption(PostReplyHintCitationsSchema);
  const shownHints = new Set<string>();
</script>

<script lang="ts">
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Brain from "@lucide/svelte/icons/brain";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Option } from "effect";
  import { analytics } from "$lib/analytics";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { useMemoryExtrasFeature } from "$lib/hooks";
  import { isCallSource } from "$lib/memory/callSource";
  import MemorySourceMeta from "$lib/memory/MemorySourceMeta.svelte";
  import { useAppStartup } from "$lib/stores/appStartup.svelte";
  import { useDismissedReplyHints } from "./dismissedReplyHints.svelte";
  import { citationKey } from "./hintCitations";

  interface Props {
    postId: string;
    replyId: string;
  }

  const { postId, replyId }: Props = $props();

  const extras = useMemoryExtrasFeature();
  const startup = useAppStartup();
  const zero = useZero();
  const dismissedHints = useDismissedReplyHints();
  const hintQuery = useZeroQuery(() =>
    extras.current ? queries.posts.replyHint({ postId, replyId }) : undefined,
  );

  const hint = $derived(hintQuery.current);
  const answer = $derived(hint?.status === "answered" ? (hint.answer ?? "") : "");
  const citations = $derived(
    answer === "" ? undefined : Option.getOrUndefined(decodeCitations(hint?.citations)),
  );
  const rows = $derived(citations ?? []);
  const visible = $derived(citations !== undefined && !dismissedHints.isDismissed(replyId));
  const labelId = $derived(`reply-hint-${replyId}`);

  const openCitation = (kind: PostReplyHintCitation["kind"]) => {
    analytics.capture("post_hint_clicked", {
      post_id: postId,
      reply_id: replyId,
      kind,
      hint_surface: "post",
    });
  };

  const dismiss = () => {
    analytics.capture("post_hint_dismissed", {
      post_id: postId,
      reply_id: replyId,
      hint_surface: "post",
    });
    dismissedHints.dismiss(replyId);
  };

  $effect(() => {
    const userId = zero.context?.userId;
    if (userId === undefined) return;

    dismissedHints.bindUser(userId);
  });

  $effect(() => {
    if (startup?.pending || !visible || shownHints.has(replyId)) return;

    shownHints.add(replyId);
    analytics.capture("post_hint_shown", {
      post_id: postId,
      reply_id: replyId,
      citation_count: rows.length,
      hint_surface: "post",
    });
  });
</script>

{#snippet citationBody(citation: PostReplyHintCitation, linked: boolean)}
  {@const meta = citation.kind === "memory" ? citation.sourceLabel : m.common_labels_decision()}
  {@const fromCall =
    citation.kind === "memory" && isCallSource({ permalink: citation.permalink, sourceKind: null })}
  <span class="min-w-0 flex-1">
    <span
      class={cn(
        "block text-[13px] leading-snug text-foreground/80 transition-colors group-hover:text-foreground group-focus-visible:text-foreground",
        citation.kind === "memory" && "line-clamp-2",
      )}
    >
      {citation.kind === "memory" ? citation.text : citation.title}
    </span>
    {#if fromCall && meta}
      <MemorySourceMeta kind="call" label={meta} class="mt-0.5 flex" />
    {:else if meta}
      <span class="mt-0.5 block text-[11px] text-foreground/70">{meta}</span>
    {/if}
  </span>
  {#if linked}
    <ArrowUpRight
      class="mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground group-focus-visible:text-foreground"
      aria-hidden="true"
    />
  {/if}
{/snippet}

{#if visible}
  <section class="px-5" aria-labelledby={labelId}>
    <div class="overflow-hidden rounded-xl border">
      <div class="bg-muted/70 px-3 pb-2.5 pt-2">
        <div class="flex items-center gap-1.5">
          <Brain class="size-3.5 shrink-0 text-foreground/70" aria-hidden="true" />
          <span id={labelId} class="text-xs font-medium text-foreground/70"
            >{m.common_labels_from_memory()}</span
          >
          <Button
            variant="ghost"
            size="icon"
            class="-my-1 -mr-1.5 ml-auto size-7 shrink-0 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-offset-0"
            aria-label={m.circles_reply_hint_dismiss()}
            onclick={dismiss}
          >
            <X class="!size-3.5" aria-hidden="true" />
          </Button>
        </div>

        <p class="mt-2 text-pretty text-sm text-foreground">{answer}</p>
      </div>

      {#if rows.length > 0}
        <ul class="flex flex-col gap-1.5 p-1">
          {#each rows as citation (citationKey(citation))}
            <li class="min-w-0">
              {#if citation.permalink}
                <a
                  href={citation.permalink}
                  class="{CITATION_ROW} {CITATION_LINK}"
                  onclick={() => openCitation(citation.kind)}
                >
                  {@render citationBody(citation, true)}
                </a>
              {:else}
                <div class={CITATION_ROW}>{@render citationBody(citation, false)}</div>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </section>
{/if}
