<script lang="ts">
  import type { AppAvatar } from "$lib/identity/actorIdentity";
  import type { ReplySearchResult, SearchResult } from "$lib/search/types";
  import AppChip from "@reintersect/connect-svelte/components/AppChip";
  import ExternalAuthorSubtitle from "@reintersect/connect-svelte/components/ExternalAuthorSubtitle";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { m } from "@reintersect/copy/messages";
  import { ReintersectMarkAvatar } from "@reintersect/ui";
  import { AgentChip, AppStreamAvatar } from "$lib/components/identity";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { usePostPrefetchIntent } from "$lib/prefetches/usePostPrefetch.svelte";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: ReplySearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();

  const prefetch = usePostPrefetchIntent(() => ({
    postId: result.postId,
    teamId: result.teamId,
    replyId: result.id,
    includeAgentRuns: true,
  }));
  const circle = $derived([result.circleEmoji, result.circleName].filter(Boolean).join(" "));
  const appAvatar = $derived<AppAvatar>(
    result.author?.avatarUrl ? { kind: "image", url: result.author.avatarUrl } : { kind: "glyph" },
  );
</script>

<PaletteRow {result} {onSelect} framed={false} {@attach prefetch.intent}>
  {#snippet leading()}
    {#if result.author?.kind === "agent"}
      <ReintersectMarkAvatar class="size-8" />
    {:else if result.author?.kind === "app"}
      <AppStreamAvatar avatar={appAvatar} class="size-8" />
    {:else if result.author?.kind === "external"}
      <ExternalPersonAvatar
        id={result.author.name}
        name={result.author.name}
        imageUrl={result.author.avatarUrl}
        sizes="32px"
        class="size-8"
      />
    {:else}
      <AvatarWrapper
        sizes="32px"
        memberId={result.author?.name ?? result.id}
        user={result.author ? { name: result.author.name, image: result.author.avatarUrl } : null}
        class="size-8"
      />
    {/if}
  {/snippet}

  {#snippet title()}
    {#if result.snippet}
      <SnippetText tokens={result.snippet} />
    {:else}
      {result.title}
    {/if}
  {/snippet}

  {#snippet context()}
    {#if result.author}
      {result.author.name}
      {#if result.author.kind === "app"}
        <AppChip class="align-middle" />
      {:else if result.author.kind === "agent"}
        <AgentChip class="align-middle" />
      {:else if result.author.kind === "external" && result.author.workspaceName !== null}
        <ExternalAuthorSubtitle
          workspaceName={result.author.workspaceName}
          peerKind={result.author.peerKind}
          class="align-middle"
        />
      {/if}
      {m.palette_row_reply_byline_suffix({ circle })}
    {:else}
      {m.palette_row_reply_byline_anonymous({ circle })}
    {/if}
    {#if result.postTitle}
      <span aria-hidden="true">·</span>
      {result.postTitle}
    {/if}
  {/snippet}
</PaletteRow>
