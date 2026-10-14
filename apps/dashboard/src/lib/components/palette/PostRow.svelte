<script lang="ts">
  import type { AppAvatar } from "$lib/identity/actorIdentity";
  import type { PostSearchResult, SearchResult } from "$lib/search/types";
  import CheckCheck from "@lucide/svelte/icons/check-check";
  import AppChip from "@reintersect/connect-svelte/components/AppChip";
  import ExternalAuthorSubtitle from "@reintersect/connect-svelte/components/ExternalAuthorSubtitle";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { m } from "@reintersect/copy/messages";
  import { Badge, ReintersectMarkAvatar } from "@reintersect/ui";
  import { AgentChip, AppStreamAvatar } from "$lib/components/identity";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { usePostPrefetchIntent } from "$lib/prefetches/usePostPrefetch.svelte";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: PostSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();

  const prefetch = usePostPrefetchIntent(() => ({
    postId: result.id,
    teamId: result.teamId,
    includeAgentRuns: true,
  }));
  const circle = $derived([result.circleEmoji, result.circleName].filter(Boolean).join(" "));
  const appAvatar = $derived<AppAvatar>(
    result.author?.avatarUrl ? { kind: "image", url: result.author.avatarUrl } : { kind: "glyph" },
  );
</script>

<PaletteRow {result} {onSelect} framed={result.derived === true} {@attach prefetch.intent}>
  {#snippet leading()}
    {#if result.derived}
      <span aria-hidden="true" class="text-base leading-none">{result.circleEmoji ?? "#"}</span>
    {:else if result.author?.kind === "agent"}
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
    {result.title}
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
      {m.palette_row_post_byline_suffix({ circle })}
    {:else if result.derived}
      {result.circleName}
    {:else}
      {circle}
    {/if}
    {#if result.snippet}
      <span aria-hidden="true">·</span>
      <SnippetText tokens={result.snippet} />
    {/if}
  {/snippet}

  {#snippet trailing()}
    {#if result.decidedAt !== undefined}
      <Badge
        variant="secondary"
        class="shrink-0 gap-1 rounded-full px-1.5 py-0 text-[10px] font-medium"
      >
        <CheckCheck class="size-2.5 text-muted-foreground" />
        {m.common_labels_decided()}
      </Badge>
    {/if}
  {/snippet}
</PaletteRow>
