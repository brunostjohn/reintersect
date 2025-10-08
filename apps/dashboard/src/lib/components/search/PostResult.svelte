<script lang="ts">
  import { Command, Avatar } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import type { PostsIndexDocument } from "@reintersect/backend/meilisearch";
  import { useZero } from "$lib/components/zero";
  import { createId } from "@paralleldrive/cuid2";

  interface Props {
    postHit: PostsIndexDocument;
    query: string;
    hasSelectedFromPreviousSearch: boolean;
  }

  interface MatchesPosition {
    start: number;
    length: number;
  }

  type MatchesPositionExt = {
    _matchesPosition: {
      [K in keyof Exclude<
        PostsIndexDocument,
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

  const { postHit, query, hasSelectedFromPreviousSearch }: Props = $props();
  const postHitExt = $derived(postHit as PostsIndexDocument & MatchesPositionExt);

  const desiredFieldsInOrder = [
    "contentWithoutMarkdown",
    "summaryWithoutMarkdown",
    "titleWithoutMarkdown",
    "betterTitle",
  ] as const satisfies (keyof PostsIndexDocument)[];

  const matchedField = $derived.by(() => {
    for (const field of desiredFieldsInOrder) {
      const matches = postHitExt._matchesPosition[field];
      if (matches) {
        return { matches, field, text: postHitExt[field] };
      }
    }

    return null;
  });

  const textToTokens = (text: string, matches: MatchesPosition[], offset: number): Tokens => {
    if (matches.length === 0) return [];

    const tokens: Tokens = [];
    const firstMatch = matches[0];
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
    if (!hasSelectedFromPreviousSearch)
      await z.mutate.searches.create({
        id: createId(),
        query,
        postId: postHit.id,
        type: "post",
      }).client;

    await goto(resolve(`/circles/${postHit.teamSlug}/conversation/${postHit.id}`));
  };
</script>

<Command.Item
  value={postHit.id}
  onSelect={handleSelect}
  class="max-w-full flex-col items-start gap-0 overflow-x-hidden"
>
  <div class="text-muted-foreground mb-1 flex items-center gap-1 text-xs">
    <Avatar.Root class="size-4">
      <Avatar.Image src={postHit.authorAvatar} />
      <Avatar.Fallback class="text-[0.4rem]">
        {postHit.authorFirstName.charAt(0).toUpperCase()}{postHit.authorLastName
          .charAt(0)
          .toUpperCase()}
      </Avatar.Fallback>
    </Avatar.Root>
    <p>{postHit.authorFirstName} in {postHit.teamEmoji}{postHit.teamName}</p>
  </div>
  <p class="mb-0.5">{postHit.titleWithoutMarkdown}</p>
  {#if matchedText}
    <div class="w-full max-w-full overflow-x-hidden">
      <p
        class="text-muted-foreground inline-block max-w-full overflow-hidden text-ellipsis whitespace-nowrap text-xs leading-tight"
      >
        {#each matchedText as token, index (index)}
          {#if token.type === "text"}
            {token.value}
          {:else}
            <span class="text-primary font-semibold">{token.value}</span>
          {/if}
        {/each}
      </p>
    </div>
  {/if}
</Command.Item>
