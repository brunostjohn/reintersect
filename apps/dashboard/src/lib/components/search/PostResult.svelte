<script lang="ts">
  import type { PostsSearchDocument } from "@reintersect/backend/meilisearch";
  import CheckCheck from "@lucide/svelte/icons/check-check";
  import { createId } from "@paralleldrive/cuid2";
  import { Avatar, Badge, Command } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { goto, preloadCode } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useZero } from "$lib/components/zero";
  import PostPrefetches from "$lib/prefetches/PostPrefetches.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    postHit: PostsSearchDocument;
    query: string;
  }

  interface MatchesPosition {
    start: number;
    length: number;
  }

  type MatchesPositionExt = {
    _matchesPosition: {
      [K in keyof Exclude<
        PostsSearchDocument,
        "id" | "orgId" | "teamId" | "createdAt"
      >]: MatchesPosition[];
    };
  };

  interface BaseToken {
    type: string;
    value: string;
  }

  interface TextToken extends BaseToken {
    type: "text";
  }

  interface MatchToken extends BaseToken {
    type: "match";
  }

  type Token = TextToken | MatchToken;
  type Tokens = Token[];

  const { postHit, query }: Props = $props();

  const postHitExt = $derived(postHit as PostsSearchDocument & MatchesPositionExt);

  const desiredFieldsInOrder = [
    "decisionTitle",
    "decisionDocumentText",
    "contentWithoutMarkdown",
    "summaryWithoutMarkdown",
  ] as const satisfies (keyof PostsSearchDocument)[];

  const matchedField = $derived.by(() => {
    for (const field of desiredFieldsInOrder) {
      const matches = postHitExt._matchesPosition[field];
      const text = postHitExt[field];
      if (matches && text !== undefined) {
        return { matches, field, text };
      }
    }

    return null;
  });

  const textToTokens = (text: string, matches: MatchesPosition[], offset: number): Tokens => {
    if (matches.length === 0) return [];

    const tokens: Tokens = [];
    const [firstMatch] = matches;
    let startIndex = Math.max(0, firstMatch.start - offset);

    if (startIndex > 0) {
      const nextWordBoundary = text.indexOf(" ", startIndex);
      if (nextWordBoundary !== -1) {
        startIndex = nextWordBoundary + 1;
      }
      tokens.push({ type: "text", value: "…" });
    }

    let currentIndex = startIndex;

    for (const match of matches) {
      if (match.start > currentIndex) {
        tokens.push({ type: "text", value: text.slice(currentIndex, match.start) });
      }

      tokens.push({ type: "match", value: text.slice(match.start, match.start + match.length) });
      currentIndex = match.start + match.length;
    }

    if (currentIndex < text.length) {
      tokens.push({ type: "text", value: text.slice(currentIndex) });
    }

    return tokens;
  };

  const matchedText = $derived.by(() => {
    if (!matchedField) return null;

    return textToTokens(matchedField.text, matchedField.matches, 50);
  });

  const z = useZero();
  const handleSelect = async () => {
    await z.mutate(
      mutators.searches.create({
        id: createId(),
        query,
        postId: postHit.id,
        type: "post",
        createdAt: Date.now(),
      }),
    ).client;

    await goto(resolve(`/circles/${postHit.circle.slug}/conversation/${postHit.id}`));
  };

  const prefetchIntent = usePrefetchIntent(() => {
    void preloadCode(resolve(`/circles/${postHit.circle.slug}/conversation/${postHit.id}`));
  });
</script>

{#if prefetchIntent.active}
  <PostPrefetches postId={postHit.id} />
{/if}

<Command.Item
  value={postHit.id}
  onSelect={handleSelect}
  {@attach prefetchIntent.attach}
  class="max-w-full flex-col items-start gap-0 overflow-x-hidden"
>
  <div class="mb-1 flex items-center gap-1 text-xs text-muted-foreground">
    <Avatar.Root class="size-4">
      <Avatar.Image src={postHit.author.avatar} />
      <Avatar.Fallback class="text-[0.4rem]">
        {postHit.author.firstName.charAt(0).toUpperCase()}
        {postHit.author.lastName
          .charAt(0)
          .toUpperCase()}
      </Avatar.Fallback>
    </Avatar.Root>
    <p>{postHit.author.firstName} in {postHit.circle.emoji}{postHit.circle.name}</p>
  </div>
  <div class="mb-0.5 flex items-center gap-1.5">
    <p>{postHit.titleWithoutMarkdown}</p>
    {#if postHit.decidedAt !== undefined}
      <Badge variant="secondary" class="gap-1 rounded-full px-1.5 py-0 text-[10px] font-medium">
        <CheckCheck class="size-2.5 text-muted-foreground" />
        Decided
      </Badge>
    {/if}
  </div>
  {#if matchedText}
    <div class="w-full max-w-full overflow-x-hidden">
      <p
        class="inline-block max-w-full overflow-hidden text-ellipsis whitespace-nowrap text-xs leading-tight text-muted-foreground"
      >
        {#each matchedText as token, index (index)}
          {#if token.type === "text"}
            {token.value}
          {:else}
            <span class="font-semibold text-primary">{token.value}</span>
          {/if}
        {/each}
      </p>
    </div>
  {/if}
</Command.Item>
