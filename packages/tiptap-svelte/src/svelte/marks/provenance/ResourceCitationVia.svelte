<script lang="ts">
  import type { ProvenanceResourceSource } from "@reintersect/tiptap/isomorphic";
  import type { CitationDataAdapter } from "./types";
  import { m } from "@reintersect/copy/messages";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import { usePrefetchIntent } from "@reintersect/ui/usePrefetchIntent";
  import { untrack } from "svelte";
  import { useNavigationPrefetch } from "#svelte/navigation/useNavigationPrefetch.svelte.ts";
  import { citationNavigation } from "./citationNavigation.ts";
  import { sharedInLabel } from "./resourceCitation.ts";
  import { useCitationSource } from "./useCitationSource.svelte.ts";

  interface Props {
    data: CitationDataAdapter;
    via: NonNullable<ProvenanceResourceSource["via"]>;
    onNavigate: () => void;
  }

  const { data, via, onNavigate }: Props = $props();

  const adapter = untrack(() => data);
  const citationSource = useCitationSource(adapter, () => via);
  const citation = $derived(citationSource.current);
  const intent = usePrefetchIntent();
  useNavigationPrefetch(() =>
    intent.active && citation.href && citation.postId && citation.teamId
      ? {
          kind: "post",
          id: citation.postId,
          teamId: citation.teamId,
          replyId: citation.replyId,
          href: citation.href,
        }
      : undefined,
  );
  const authorName = $derived(
    citation.source?.author?.name ||
      (citation.complete ? m.editor_provenance_unknown_author() : undefined),
  );
  const navigate = $derived(citationNavigation(citation.href, onNavigate));
</script>

<p class="mt-1 text-xs text-muted-foreground" {@attach intent.attach}>
  {#if citation.loading || !(authorName || citation.complete || citation.error)}
    <Skeleton tag="span" class="inline-block h-3 w-32 align-middle" />
    <span class="sr-only">{m.common_status_loading()}</span>
  {:else if citation.error && !citation.source}
    {m.editor_provenance_load_failed()}
  {:else if citation.source && authorName}
    {m.editor_provenance_resource_shared_by({ author: authorName })}
  {/if}
  {#if citation.href !== undefined}
    <a
      href={citation.href}
      onclick={navigate}
      aria-label={citation.navigationLabel}
      class="relative z-[1] underline decoration-muted-foreground/50 underline-offset-[3px] transition-colors hover:text-foreground"
    >
      {sharedInLabel(via.kind)}
    </a>
  {:else if citation.source}
    {sharedInLabel(via.kind)}
  {:else if citation.complete && !citation.error}
    {m.editor_provenance_message_unavailable()}
  {/if}
</p>
