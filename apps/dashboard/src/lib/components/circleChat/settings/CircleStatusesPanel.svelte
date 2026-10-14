<script lang="ts">
  import type { CircleStatusSource } from "./statusSet";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { mutators, queries } from "@reintersect/zero";
  import { prefersReducedMotion } from "svelte/motion";
  import { slide } from "svelte/transition";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import CircleStatusesSkeleton from "./CircleStatusesSkeleton.svelte";
  import RemoveStatusDialog from "./RemoveStatusDialog.svelte";
  import StatusPhaseGroup from "./StatusPhaseGroup.svelte";
  import StatusProposalCard from "./StatusProposalCard.svelte";
  import { activeLabels, circleStatusSet } from "./statusSet";

  interface Props {
    teamId: string;
    teamSlug: string;
    canManage: boolean;
    canEdit: boolean;
  }

  const { teamId, teamSlug, canManage, canEdit }: Props = $props();

  const statusesQuery = useZeroQuery(() => queries.circleChat.statuses({ teamId }));
  const updateStatus = useZeroMutation(() => ({
    mutator: mutators.circleChat.renameStatus,
    errorMessage: m.circle_chat_settings_status_update_failed(),
  }));
  const createStatus = useZeroMutation(() => ({
    mutator: mutators.circleChat.createStatus,
    errorMessage: m.circle_chat_settings_status_create_failed(),
  }));
  const removeStatus = useZeroMutation(() => ({
    mutator: mutators.circleChat.removeStatus,
    errorMessage: m.circle_chat_settings_status_remove_failed(),
  }));
  const acceptProposal = useZeroMutation(() => ({
    mutator: mutators.circleChat.reviewStatusProposal,
    errorMessage: m.circle_chat_settings_proposal_accept_failed(),
  }));
  const dismissProposal = useZeroMutation(() => ({
    mutator: mutators.circleChat.reviewStatusProposal,
    errorMessage: m.circle_chat_settings_proposal_dismiss_failed(),
  }));

  let removeOpen = $state(false);
  let removing = $state<CircleStatusSource | null>(null);

  const loadState = $derived.by(() => {
    if (!statusesQuery.stale && statusesQuery.error) return "error";
    if (statusesQuery.stale || statusesQuery.loading) return "loading";

    return "ready";
  });
  const statusSet = $derived(circleStatusSet(statusesQuery.current ?? []));
  const takenLabels = $derived(activeLabels(statusSet));
  const motion = $derived({ duration: prefersReducedMotion.current ? 0 : 180 });

  const askToRemove = (status: CircleStatusSource) => {
    removing = status;
    removeOpen = true;
  };
</script>

{#if loadState === "error"}
  <div
    class="flex items-center gap-3 rounded-xl border border-muted-foreground/20 px-4 py-4 sm:px-5"
    role="alert"
  >
    <CircleAlert class="size-4 shrink-0 text-destructive" />
    <p class="text-[13px] text-muted-foreground">{m.circle_chat_settings_statuses_load_failed()}</p>
  </div>
{:else if loadState === "loading"}
  <CircleStatusesSkeleton />
{:else}
  {#if statusSet.proposals.length > 0}
    <section class="mb-8" aria-labelledby="circle-status-proposals" transition:slide={motion}>
      <h2 id="circle-status-proposals" class="mb-2 text-sm font-medium text-muted-foreground">
        {m.circle_chat_settings_statuses_proposals_heading()}
      </h2>
      <div class="flex flex-col gap-2">
        {#each statusSet.proposals as proposal (proposal.id)}
          <div transition:slide={motion}>
            <StatusProposalCard
              {proposal}
              {teamId}
              {teamSlug}
              canReview={canManage}
              onaccept={(icon) =>
                void acceptProposal.mutate({ teamId, statusId: proposal.id, accept: true, icon })}
              ondismiss={() =>
                void dismissProposal.mutate({ teamId, statusId: proposal.id, accept: false })}
            />
          </div>
        {/each}
      </div>
    </section>
  {/if}

  <div>
    <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
      {#each statusSet.groups as group, index (group.phase)}
        {#if index > 0}
          <div class="border-t border-border/70"></div>
        {/if}
        <StatusPhaseGroup
          phase={group.phase}
          statuses={group.statuses}
          canRemove={canEdit}
          canCreate={canEdit}
          {takenLabels}
          onrename={(status, label) =>
            void updateStatus.mutate({ teamId, statusId: status.id, label })}
          onicon={(status, icon) =>
            void updateStatus.mutate({ teamId, statusId: status.id, label: status.label, icon })}
          onremove={askToRemove}
          oncreate={(status) => void createStatus.mutate({ teamId, id: createId(), ...status })}
        />
      {/each}
    </div>
    {#if statusSet.customCount === 0 && statusSet.proposals.length === 0}
      <p class="mt-3 text-[13px] text-muted-foreground">
        {canEdit
          ? m.circle_chat_settings_statuses_empty_can_add()
          : m.circle_chat_settings_statuses_empty()}
      </p>
    {/if}
  </div>
{/if}

<RemoveStatusDialog
  bind:open={removeOpen}
  status={removing}
  onconfirm={(status) => void removeStatus.mutate({ teamId, statusId: status.id })}
/>
