<script lang="ts">
  import type { ProvenanceSourceKind } from "@reintersect/tiptap/isomorphic";
  import type { JSONContent } from "@tiptap/core";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { conversationPath, replyPath } from "@reintersect/effect/schema";
  import { buttonVariants, cn, FacehashAvatar, Timestamp } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { contentToPlainText } from "#svelte/contentToPlainText.ts";
  import { useMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";
  import { useDecisionUpdatedAt } from "./decisionUpdatedAtContext.ts";

  interface Props {
    kind: ProvenanceSourceKind;
    onNavigate: () => void;
    quote: string | null;
    ref: string;
  }

  const { kind, onNavigate, quote, ref }: Props = $props();

  const CONTEXT_WINDOW = 90;

  const isPost = $derived(kind === "post");

  const { imageResolver } = useMentionAdapter();
  const decisionUpdatedAt = useDecisionUpdatedAt();
  const postQuery = useZeroQuery(() =>
    isPost ? queries.citations.citedPost({ postId: ref }) : undefined,
  );
  const replyQuery = useZeroQuery(() =>
    isPost ? undefined : queries.citations.citedReply({ replyId: ref }),
  );
  const source = $derived((isPost ? postQuery.current : replyQuery.current) ?? null);
  const circleId = $derived(isPost ? postQuery.current?.teamId : replyQuery.current?.post?.teamId);
  const circleQuery = useZeroQuery(() =>
    circleId ? queries.circles.byId({ circleId }) : undefined,
  );
  const href = $derived.by(() => {
    const teamSlug = circleQuery.current?.slug;
    const postId = isPost ? postQuery.current?.id : replyQuery.current?.postId;

    if (!(teamSlug && postId)) return undefined;
    if (isPost) return conversationPath({ postId, teamSlug });

    return replyPath({
      parentReplyId: replyQuery.current?.repliesToId,
      postId,
      replyId: ref,
      teamSlug,
    });
  });

  const author = $derived(source?.author?.user ?? null);
  const authorName = $derived(userDisplayName(author, "Unknown"));

  const collapse = (value: string) => value.replace(/\s+/gu, " ").trim();
  const body = $derived(
    source?.content
      ? collapse(contentToPlainText(source.content as JSONContent, isPost ? "posts" : "comments"))
      : "",
  );
  const needle = $derived(quote === null ? "" : collapse(quote));
  const matchIndex = $derived(
    needle === "" || body === ""
      ? -1
      : body.toLocaleLowerCase().indexOf(needle.toLocaleLowerCase()),
  );

  const before = $derived(matchIndex <= 0 ? "" : body.slice(0, matchIndex));
  const matched = $derived(
    matchIndex < 0 ? "" : body.slice(matchIndex, matchIndex + needle.length),
  );
  const after = $derived(matchIndex < 0 ? "" : body.slice(matchIndex + needle.length));
  const leading = $derived(
    before.length > CONTEXT_WINDOW ? `…${before.slice(-CONTEXT_WINDOW)}` : before,
  );
  const trailing = $derived(
    after.length > CONTEXT_WINDOW ? `${after.slice(0, CONTEXT_WINDOW)}…` : after,
  );
  const decisionTimestamp = $derived(decisionUpdatedAt?.());
  const editedSinceDecision = $derived(
    source?.editedAt != null && decisionTimestamp != null && source.editedAt > decisionTimestamp,
  );
</script>

<div class="flex flex-col gap-2 px-3.5 py-3">
  <div class="flex items-center gap-1.5">
    <FacehashAvatar
      id={source?.authorId ?? ref}
      name={authorName}
      imageUrl={imageResolver(author?.image)}
      class="size-6 shrink-0"
    />
    <p class="min-w-0 truncate text-sm font-medium leading-none" title={authorName}>{authorName}</p>
    <div class="ml-auto flex shrink-0 items-center gap-1">
      {#if source?.createdAt}
        <span class="whitespace-nowrap">
          <Timestamp time={source.createdAt} format="date" />
        </span>
      {/if}
      <a
        class={cn(
          buttonVariants({ variant: "ghost", size: "icon" }),
          "size-7 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground",
          href === undefined && "pointer-events-none opacity-50",
        )}
        aria-label={isPost ? "Open the original post" : "Open this reply in the thread"}
        aria-disabled={href === undefined}
        {href}
        onclick={onNavigate}
      >
        <ArrowUpRight class="size-4" />
      </a>
    </div>
  </div>

  {#if body === ""}
    <p class="text-[13px] leading-[1.55] text-muted-foreground">Message unavailable</p>
  {:else if matchIndex < 0}
    <p class="text-[13px] leading-[1.55] text-muted-foreground">{body}</p>
  {:else}
    <!-- biome-ignore format: whitespace around the highlight is rendered, so these must stay adjacent -->
    <p class="text-[13px] leading-[1.55] text-muted-foreground">{leading}<mark
        class="bg-transparent font-medium text-foreground">{matched}</mark>{trailing}</p>
  {/if}

  {#if editedSinceDecision}
    <p class="text-xs text-muted-foreground">Edited since this decision</p>
  {/if}
</div>
