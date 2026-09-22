<script lang="ts">
  import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
  import type { ExternalReferenceProps } from "./types";
  import GithubStatusIcon from "./GithubStatusIcon.svelte";
  import LinearIcon from "./LinearIcon.svelte";
  import { referenceDetailLabel, referencePresentation } from "./presentation";

  interface Props extends ExternalReferenceProps {
    details?: ExternalReferenceDetails;
  }

  const { provider, identifier, url, title, label, details }: Props = $props();

  const presentation = $derived(referencePresentation({ provider, identifier, url, title }));
  const github = $derived(details?.provider === "github" ? details : undefined);
  const text = $derived(label ?? (details ? referenceDetailLabel(details) : title) ?? identifier);
</script>

<span
  class="flex size-4 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-3.5"
>
  {#if presentation.githubTarget}
    <GithubStatusIcon kind={presentation.githubTarget.kind} details={github} />
  {:else}
    <LinearIcon />
  {/if}
</span>
<span class="min-w-0 max-w-[40ch] truncate">{text}</span>
