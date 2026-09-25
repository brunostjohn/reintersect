<script lang="ts">
  import type { TeamVisibility } from "@reintersect/database/zero";
  import { Button } from "@reintersect/ui";
  import DeleteCircleModal from "$lib/components/teams/DeleteCircleModal.svelte";
  import LeaveCircleDialog from "$lib/components/teams/LeaveCircleDialog.svelte";

  interface Props {
    teamId: string;
    isOwner: boolean;
    canDelete: boolean;
    name: string;
    slug: string;
    visibility: TeamVisibility;
  }

  const { name, slug, visibility, teamId, isOwner, canDelete }: Props = $props();

  let leaveDialogOpen = $state(false);

  const canLeave = $derived(visibility !== "public");
</script>

<LeaveCircleDialog {teamId} {isOwner} bind:open={leaveDialogOpen} />

{#if canLeave || canDelete}
  <section class="mt-12" aria-labelledby="circle-danger-zone-heading">
    <h2 id="circle-danger-zone-heading" class="mb-2.5 text-[13px] font-semibold">Danger zone</h2>
    <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
      {#if canLeave}
        <div class="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
          <div class="min-w-0">
            <p class="text-sm font-medium">Leave circle</p>
            <p class="mt-px text-[13px] text-muted-foreground">
              Remove yourself as a member of this circle
            </p>
          </div>
          <Button
            variant="secondary"
            class="h-8 shrink-0 rounded-md px-3 text-[13px]"
            onclick={() => (leaveDialogOpen = true)}
          >
            Leave circle…
          </Button>
        </div>
      {/if}
      {#if canLeave && canDelete}
        <div class="border-t border-border/70"></div>
      {/if}
      {#if canDelete}
        <div class="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
          <div class="min-w-0">
            <p class="text-sm font-medium">Delete circle</p>
            <p class="mt-px text-[13px] text-muted-foreground">
              Permanently delete this circle and all its data
            </p>
          </div>
          <DeleteCircleModal
            {name}
            {slug}
            triggerLabel="Delete circle…"
            triggerVariant="secondary"
            triggerClass="h-8 shrink-0 rounded-md px-3 text-[13px]"
          />
        </div>
      {/if}
    </div>
  </section>
{/if}
