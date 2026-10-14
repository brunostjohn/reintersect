<script lang="ts">
  import type { DirectMessageSearchResult, SearchResult } from "$lib/search/types";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { queries } from "@reintersect/zero";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: DirectMessageSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();

  const partnerQuery = useZeroQuery(() => queries.people.person({ memberId: result.partnerId }));

  const partnerName = $derived(
    userDisplayName(partnerQuery.current?.user, "") || (result.mine ? "" : result.context),
  );
  const byline = $derived(
    partnerName
      ? m.palette_row_direct_message_with({ name: partnerName })
      : m.palette_row_direct_message_fallback(),
  );
  const sameYear = $derived(new Date(result.createdAt).getFullYear() === new Date().getFullYear());
  const date = $derived(
    new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      ...(sameYear ? {} : { year: "numeric" }),
    }).format(result.createdAt),
  );
</script>

<PaletteRow {result} {onSelect} framed={false}>
  {#snippet leading()}
    <AvatarWrapper sizes="32px" memberId={result.partnerId} class="size-8" presence />
  {/snippet}

  {#snippet title()}
    {#if result.mine}
      <span class="mr-1 font-normal text-muted-foreground">
        {m.palette_row_direct_message_you_prefix()}
      </span>
    {/if}
    {#if result.snippet}
      <SnippetText tokens={result.snippet} />
    {:else}
      {result.title}
    {/if}
  {/snippet}

  {#snippet context()}
    {byline}
    <span aria-hidden="true">·</span>
    {date}
  {/snippet}
</PaletteRow>
