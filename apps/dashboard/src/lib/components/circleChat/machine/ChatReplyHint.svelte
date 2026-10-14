<script module lang="ts">
  const SOURCE_CLASS =
    "inline-flex min-w-0 max-w-[18rem] items-center gap-1 rounded-sm text-xs leading-5 text-muted-foreground";
  const SOURCE_LINK_CLASS = `${SOURCE_CLASS} transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`;
  const DECISION_GLYPH_CLASS = "text-emerald-600 dark:text-emerald-400";
  const shownHints = new Set<string>();
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ReplyHintSurface } from "$lib/analytics/types";
  import type { ChatReplyHint, FilingState } from "$lib/components/circleChat/types";
  import type { HintCitationSource } from "$lib/components/teams/postView/hints/hintCitations";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { Option } from "effect";
  import { analytics } from "$lib/analytics";
  import { filedConversationId } from "$lib/components/circleChat/corrections/correctionOptions";
  import { useDismissedReplyHints } from "$lib/components/teams/postView/hints/dismissedReplyHints.svelte";
  import { citationSource } from "$lib/components/teams/postView/hints/hintCitations";
  import { useZero } from "$lib/components/zero";
  import { memorySourceIcon } from "$lib/memory/callSource";
  import { useAppStartup } from "$lib/stores/appStartup.svelte";

  interface Props {
    hint: ChatReplyHint;
    messageId: string;
    filing: FilingState;
    surface: Exclude<ReplyHintSurface, "post">;
    live: boolean;
    class?: string;
  }

  const { hint, messageId, filing, surface, live, class: className }: Props = $props();

  const zero = useZero();
  const startup = useAppStartup();
  const dismissedHints = useDismissedReplyHints();

  let expanded = $state(false);
  let clamped = $state(false);

  const visible = $derived(!dismissedHints.isDismissed(messageId));
  const sources = $derived(hint.citations.map(citationSource));
  const toggles = $derived(clamped || expanded);
  const postId = $derived(Option.getOrNull(filedConversationId(filing)));
  const labelId = $derived(`chat-hint-${surface}-${messageId}`);

  const measureClamp: Attachment<HTMLElement> = (node) => {
    const observer = new ResizeObserver(() => {
      if (!expanded) clamped = node.scrollHeight > node.clientHeight + 1;
    });

    observer.observe(node);

    return () => observer.disconnect();
  };

  const openSource = (source: HintCitationSource) => {
    analytics.capture("post_hint_clicked", {
      post_id: postId,
      reply_id: messageId,
      kind: source.citation,
      hint_surface: surface,
    });
  };

  const dismiss = () => {
    analytics.capture("post_hint_dismissed", {
      post_id: postId,
      reply_id: messageId,
      hint_surface: surface,
    });
    dismissedHints.dismiss(messageId);
  };

  $effect(() => {
    const userId = zero.context?.userId;
    if (userId === undefined) return;

    dismissedHints.bindUser(userId);
  });

  $effect(() => {
    const shownKey = `${surface}:${messageId}`;
    if (startup?.pending || !live || !visible || shownHints.has(shownKey)) return;

    shownHints.add(shownKey);
    analytics.capture("post_hint_shown", {
      post_id: postId,
      reply_id: messageId,
      citation_count: hint.citations.length,
      hint_surface: surface,
    });
  });
</script>

{#snippet sourceBody(source: HintCitationSource)}
  {@const Glyph = memorySourceIcon(source.kind)}
  <Glyph
    class={cn("size-3.5 shrink-0", source.kind === "decision" && DECISION_GLYPH_CLASS)}
    aria-hidden="true"
  />
  <span class="min-w-0 truncate">{source.label}</span>
{/snippet}

{#if visible}
  <section
    class={cn("min-w-0 max-w-xl text-[13px] leading-5", className)}
    aria-labelledby={labelId}
    data-chat-hint={messageId}
  >
    <button
      type="button"
      class="relative float-right -mr-1 ml-2 flex size-5 items-center justify-center rounded-full text-muted-foreground/70 transition-colors before:absolute before:-inset-1.5 before:content-[''] hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={m.circles_reply_hint_dismiss()}
      onclick={dismiss}
      data-chat-hint-dismiss=""
    >
      <X class="size-3.5" aria-hidden="true" />
    </button>

    <p
      class={cn("text-pretty text-muted-foreground", !expanded && "line-clamp-2")}
      data-chat-hint-answer=""
      {@attach measureClamp}
    >
      <span id={labelId} class="font-medium text-foreground/70">
        {m.circle_chat_machine_hint_label()}
      </span>
      <span aria-hidden="true">·</span>
      {hint.answer}
    </p>

    {#if sources.length > 0 || toggles}
      <div class="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
        {#if sources.length > 0}
          <ul
            class="flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-0.5"
            aria-label={m.circle_chat_machine_hint_sources()}
          >
            {#each sources as source (source.key)}
              <li class="flex min-w-0 max-w-full">
                {#if source.href}
                  <a
                    href={source.href}
                    class={SOURCE_LINK_CLASS}
                    onclick={() => openSource(source)}
                    data-chat-hint-source={source.citation}
                  >
                    {@render sourceBody(source)}
                  </a>
                {:else}
                  <span class={SOURCE_CLASS} data-chat-hint-source={source.citation}>
                    {@render sourceBody(source)}
                  </span>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}

        {#if toggles}
          <button
            type="button"
            class="rounded-sm text-xs font-medium leading-5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={expanded}
            onclick={() => (expanded = !expanded)}
            data-chat-hint-toggle=""
          >
            {expanded ? m.circle_chat_machine_hint_less() : m.circle_chat_machine_hint_more()}
          </button>
        {/if}
      </div>
    {/if}
  </section>
{/if}
