<script lang="ts">
  import type { CircleStatusIcon } from "@reintersect/effect/schema";
  import type { CircleStatusSource } from "./statusSet";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";
  import ProposalExampleLink from "./ProposalExampleLink.svelte";
  import StatusIcon from "./StatusIcon.svelte";
  import StatusIconPicker from "./StatusIconPicker.svelte";
  import { statusIconFrom } from "./statusIcons";
  import { proposalExamples } from "./statusSet";

  interface Props {
    proposal: CircleStatusSource;
    teamId: string;
    teamSlug: string;
    canReview: boolean;
    onaccept: (icon: CircleStatusIcon | null) => void;
    ondismiss: () => void;
  }

  const { proposal, teamId, teamSlug, canReview, onaccept, ondismiss }: Props = $props();

  let picked = $state<CircleStatusIcon | null | undefined>(undefined);

  const icon = $derived(
    picked === undefined ? Option.getOrNull(statusIconFrom(proposal.icon)) : picked,
  );
  const examples = $derived(proposalExamples(proposal));
  const evidenceCount = $derived(Array.dedupe(proposal.examplePostIds).length);
</script>

<article
  class="@container/proposal rounded-xl border border-dashed border-border bg-background p-4 sm:px-5"
  aria-label={m.circle_chat_settings_proposal_region({ label: proposal.label })}
  data-status-proposal={proposal.id}
>
  <div
    class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 @md/proposal:grid-cols-[auto_minmax(0,1fr)_auto]"
  >
    {#if canReview}
      <StatusIconPicker
        phase={proposal.phase}
        {icon}
        label={proposal.label}
        onselect={(next) => (picked = next)}
      />
    {:else}
      <span class="flex size-7 shrink-0 items-center justify-center" aria-hidden="true">
        <StatusIcon phase={proposal.phase} {icon} />
      </span>
    {/if}

    <div class="min-w-0">
      <p class="truncate text-sm font-medium" title={proposal.label}>{proposal.label}</p>
      <p class="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted-foreground">
        <span>{phaseLabel(proposal.phase)}</span>
        {#if evidenceCount > 0}
          <span aria-hidden="true">·</span>
          <span>{m.circle_chat_settings_proposal_why({ count: evidenceCount })}</span>
        {/if}
      </p>
    </div>

    {#if evidenceCount > 0}
      <ul
        class="col-start-2 row-start-2 mt-4 flex flex-col items-start gap-1 empty:hidden @md/proposal:col-end-4"
        aria-label={m.circle_chat_settings_proposal_examples()}
      >
        {#each examples as postId (postId)}
          <ProposalExampleLink {teamId} {teamSlug} {postId} />
        {/each}
      </ul>
    {/if}

    <div
      class="col-start-2 row-start-3 mt-4 flex items-center gap-2 @md/proposal:col-start-3 @md/proposal:row-start-1 @md/proposal:mt-0"
    >
      {#if canReview}
        <Button
          variant="ghost"
          class="-ms-3 h-8 rounded-md px-3 text-[13px] @md/proposal:ms-0"
          onclick={ondismiss}
        >
          {m.circle_chat_settings_proposal_dismiss()}
        </Button>
        <Button
          variant="secondary"
          class="h-8 rounded-md px-3 text-[13px]"
          onclick={() => onaccept(icon)}
        >
          {m.circle_chat_settings_proposal_accept()}
        </Button>
      {:else}
        <p class="text-[13px] text-muted-foreground">
          {m.circle_chat_settings_proposal_admin_only()}
        </p>
      {/if}
    </div>
  </div>
</article>
