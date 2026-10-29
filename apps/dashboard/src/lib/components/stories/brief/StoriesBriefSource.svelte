<script module lang="ts">
  type SourceGlyph = "emoji" | "story" | "decision" | "call" | "agent";

  interface SourceView {
    readonly glyph: SourceGlyph;
    readonly emoji: string | null;
    readonly title: string;
    readonly context: string | null;
    readonly href: string | null;
    readonly storyId: string | null;
  }

  const ROW_CLASS =
    "grid grid-cols-[16px_minmax(0,1fr)] items-center gap-x-2.5 rounded-lg px-1.5 py-1.5 text-[13px] leading-5";
</script>

<script lang="ts">
  import type { StoryBriefSentence } from "@reintersect/effect/schema";
  import BookOpenText from "@lucide/svelte/icons/book-open-text";
  import Bot from "@lucide/svelte/icons/bot";
  import Gavel from "@lucide/svelte/icons/gavel";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { agentConversationPath, callPath, conversationPath } from "@reintersect/effect/schema";
  import { conversationTitleLabel } from "@reintersect/tiptap-svelte";
  import { cn, Skeleton } from "@reintersect/ui";
  import { PHASE_TONES } from "@reintersect/ui/phaseGlyph";
  import { queries } from "@reintersect/zero";
  import { Match, Option, pipe } from "effect";
  import { analytics } from "$lib/analytics";
  import { storyPath } from "$lib/components/stories/storiesPage";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    source: StoryBriefSentence["sources"][number];
  }

  const { source }: Props = $props();

  const story = useZeroQuery(() =>
    source.kind === "story" ? queries.stories.reference({ storyId: source.id }) : undefined,
  );
  const conversation = useZeroQuery(() =>
    source.kind === "conversation" ? queries.posts.reference({ postId: source.id }) : undefined,
  );
  const decision = useZeroQuery(() =>
    source.kind === "decision"
      ? queries.citations.citedSource({ kind: "resolution_note", ref: source.id })
      : undefined,
  );
  const call = useZeroQuery(() =>
    source.kind === "call" ? queries.calls.reference({ callId: source.id }) : undefined,
  );
  const agentChat = useZeroQuery(() =>
    source.kind === "agentChat" ? queries.ai.conversation({ id: source.id }) : undefined,
  );

  const read = $derived(
    Match.value(source.kind).pipe(
      Match.when("story", () => story),
      Match.when("conversation", () => conversation),
      Match.when("decision", () => decision),
      Match.when("call", () => call),
      Match.when("agentChat", () => agentChat),
      Match.exhaustive,
    ),
  );

  const view = $derived.by(() =>
    Match.value(source.kind).pipe(
      Match.when("story", () =>
        Option.map(
          Option.fromNullable(story.current),
          (row): SourceView => ({
            glyph: row.emoji ? "emoji" : "story",
            emoji: row.emoji ?? null,
            title: row.title.trim() || m.stories_untitled(),
            context: m.circle_chat_status_phase({ phase: row.phase }),
            href: storyPath(row.id),
            storyId: row.id,
          }),
        ),
      ),
      Match.when("conversation", () =>
        Option.map(
          Option.fromNullable(conversation.current),
          (post): SourceView => ({
            glyph: "emoji",
            emoji: post.team?.emoji ?? null,
            title: conversationTitleLabel(post, m.common_labels_untitled_conversation()),
            context: post.team?.name ?? null,
            href: post.team
              ? conversationPath({ postId: post.id, teamSlug: post.team.slug })
              : null,
            storyId: null,
          }),
        ),
      ),
      Match.when("decision", () =>
        pipe(
          Option.fromNullable(decision.current),
          Option.flatMap((post) =>
            Option.map(
              Option.fromNullable(post.decisions),
              (record): SourceView => ({
                glyph: "decision",
                emoji: null,
                title: record.titleText,
                context: post.team?.name ?? null,
                href: post.team
                  ? conversationPath({ postId: post.id, teamSlug: post.team.slug })
                  : null,
                storyId: null,
              }),
            ),
          ),
        ),
      ),
      Match.when("call", () =>
        Option.map(
          Option.fromNullable(call.current),
          (record): SourceView => ({
            glyph: "call",
            emoji: null,
            title:
              record.title?.trim() ||
              conversationTitleLabel(record.post, m.stories_brief_source_call()),
            context: record.team?.name ?? null,
            href:
              record.post && record.team
                ? callPath({
                    callId: record.id,
                    postId: record.post.id,
                    teamSlug: record.team.slug,
                  })
                : null,
            storyId: null,
          }),
        ),
      ),
      Match.when("agentChat", () =>
        Option.map(
          Option.fromNullable(agentChat.current),
          (chat): SourceView => ({
            glyph: "agent",
            emoji: null,
            title: chat.title?.trim() || m.common_labels_untitled_conversation(),
            context: null,
            href: agentConversationPath({ conversationId: chat.id }),
            storyId: null,
          }),
        ),
      ),
      Match.exhaustive,
    ),
  );

  const shown = $derived(Option.getOrUndefined(view));

  const trackOpen = (storyId: string | null) => {
    if (storyId === null) return;

    analytics.capture("story_opened", { story_id: storyId, from: "brief" });
  };
</script>

{#snippet content(row: SourceView)}
  <span class="flex h-5 items-center justify-center" aria-hidden="true">
    {#if row.glyph === "emoji" && row.emoji}
      <span class="text-[13px] leading-none">{row.emoji}</span>
    {:else if row.glyph === "decision"}
      <Gavel class={cn("size-3.5", PHASE_TONES.decided)} />
    {:else if row.glyph === "call"}
      <Phone class="size-3.5 text-muted-foreground" />
    {:else if row.glyph === "agent"}
      <Bot class="size-3.5 text-muted-foreground" />
    {:else}
      <BookOpenText class="size-3.5 text-muted-foreground" />
    {/if}
  </span>
  <span class="flex min-w-0 flex-col">
    <span class="truncate font-medium text-foreground">{row.title}</span>
    {#if row.context}
      <span class="truncate text-xs text-muted-foreground">{row.context}</span>
    {/if}
  </span>
{/snippet}

<li data-brief-source={source.kind}>
  {#if shown}
    {#if shown.href}
      <a
        href={shown.href}
        class={cn(
          ROW_CLASS,
          "transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        )}
        onclick={() => trackOpen(shown.storyId)}
      >
        {@render content(shown)}
      </a>
    {:else}
      <div class={ROW_CLASS}>
        {@render content(shown)}
      </div>
    {/if}
  {:else if read.error !== undefined}
    <p class="px-1.5 py-1.5 text-[13px] leading-5 text-muted-foreground" role="alert">
      {m.stories_brief_source_failed()}
    </p>
  {:else if read.complete}
    <p class="px-1.5 py-1.5 text-[13px] leading-5 text-muted-foreground">
      {m.stories_brief_source_unavailable()}
    </p>
  {:else}
    <div class={ROW_CLASS} aria-hidden="true">
      <Skeleton class="size-3.5 rounded-full" />
      <Skeleton class="h-3.5 w-3/4" />
    </div>
  {/if}
</li>
