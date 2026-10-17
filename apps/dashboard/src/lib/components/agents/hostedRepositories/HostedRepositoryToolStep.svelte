<script lang="ts">
  import type { HostedRepositoryToolPart } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { useDisclosure } from "$lib/components/agents/disclosure";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";
  import { hostedRepositoryStepOf } from "./hostedRepositoryParts";

  interface Props {
    part: HostedRepositoryToolPart;
    isLast: boolean;
    shimmer: boolean;
    disclosureKey?: string;
  }

  const { part, isLast, shimmer, disclosureKey }: Props = $props();

  const disclosure = useDisclosure(() => disclosureKey);

  const step = $derived(hostedRepositoryStepOf(part));
  const refusal = $derived(step.refusal);
  const githubFix = $derived(step.githubFix);
  const open = $derived(refusal !== undefined && (disclosure.intent ?? false));
</script>

{#snippet detail()}
  {#if refusal}
    <div class="bg-muted/30 rounded-md border px-3 py-2 text-xs" data-hosted-repository-refusal>
      <p class="text-foreground">{refusal.message}</p>

      {#if refusal.detail}
        <pre
          class="bg-background text-muted-foreground mt-2 overflow-x-auto rounded border px-2 py-1.5 font-mono text-[11px]"
        >{refusal.detail}</pre>
      {/if}

      <p class="text-muted-foreground mt-2">{refusal.recovery}</p>
    </div>
  {/if}
{/snippet}

{#snippet githubFixLine()}
  {#if githubFix}
    <p class="-mt-1.5 text-xs leading-4" data-hosted-repository-github-fix>
      {githubFix.reason}
      {#if githubFix.url}
        <a
          class="text-foreground hover:text-foreground/80 underline underline-offset-2"
          href={githubFix.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {m.agents_activity_hosted_repository_github_fix_link()}
        </a>
      {/if}
    </p>
  {/if}
{/snippet}

<ChainStep
  {isLast}
  expandable={refusal !== undefined}
  {detail}
  {open}
  onOpenChange={() => disclosure.set(!open)}
  trailing={githubFix ? githubFixLine : undefined}
>
  <PartActivity activity={step.activity} {shimmer} />
</ChainStep>
