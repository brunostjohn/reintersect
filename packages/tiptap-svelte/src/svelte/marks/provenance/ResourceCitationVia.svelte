<script lang="ts">
  import type { ProvenanceResourceSource } from "@reintersect/tiptap/isomorphic";
  import { m } from "@reintersect/copy/messages";
  import { actorDisplayName } from "@reintersect/effect/clientUtils";
  import { citationNavigation } from "./citationNavigation.ts";
  import { sharedInLabel } from "./resourceCitation.ts";
  import { useCitationSource } from "./useCitationSource.svelte.ts";

  interface Props {
    via: NonNullable<ProvenanceResourceSource["via"]>;
    onNavigate: () => void;
  }

  const { via, onNavigate }: Props = $props();

  const citationSource = useCitationSource(() => via);
  const citation = $derived(citationSource.current);
  const authorName = $derived(
    actorDisplayName(citation.source?.author, m.editor_provenance_unknown_author()),
  );
  const navigate = $derived(citationNavigation(citation.href, onNavigate));
</script>

<p class="mt-1 text-xs text-muted-foreground">
  {m.editor_provenance_resource_shared_by({ author: authorName })}
  {#if citation.href !== undefined}
    <a
      href={citation.href}
      onclick={navigate}
      aria-label={citation.navigationLabel}
      class="relative z-[1] underline decoration-muted-foreground/50 underline-offset-[3px] transition-colors hover:text-foreground"
    >
      {sharedInLabel(via.kind)}
    </a>
  {:else}
    {sharedInLabel(via.kind)}
  {/if}
</p>
