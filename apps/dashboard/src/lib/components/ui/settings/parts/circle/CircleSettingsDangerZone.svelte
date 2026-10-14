<script lang="ts">
  import type { TeamJoinPolicy, TeamVisibility } from "@reintersect/database/zero";
  import { m } from "@reintersect/copy/messages";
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
    joinPolicy: TeamJoinPolicy;
  }

  const { name, slug, visibility, joinPolicy, teamId, isOwner, canDelete }: Props = $props();

  let leaveDialogOpen = $state(false);

  const canLeave = $derived(visibility !== "public");
  const everyones = $derived(joinPolicy === "everyone");
</script>

<LeaveCircleDialog {teamId} {isOwner} bind:open={leaveDialogOpen} />

{#if canLeave || canDelete}
  <section class="mt-12" aria-labelledby="circle-danger-zone-heading">
    <h2 id="circle-danger-zone-heading" class="mb-2.5 text-[13px] font-semibold">
      {m.settings_circle_danger_zone_heading()}
    </h2>
    <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
      {#if canLeave}
        <div class="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
          <div class="min-w-0">
            <p class="text-sm font-medium">{m.circles_actions_leave_circle()}</p>
            <p class="mt-px text-[13px] text-muted-foreground">
              {m.settings_circle_danger_zone_leave_description()}
            </p>
          </div>
          <Button
            variant="secondary"
            class="h-8 shrink-0 rounded-md px-3 text-[13px]"
            onclick={() => (leaveDialogOpen = true)}
          >
            {m.settings_circle_danger_zone_leave_action()}
          </Button>
        </div>
      {/if}
      {#if canLeave && canDelete}
        <div class="border-t border-border/70"></div>
      {/if}
      {#if canDelete && everyones}
        <p class="px-4 py-4 text-[13px] text-muted-foreground sm:px-5">
          {m.settings_circle_danger_zone_everyone_note()}
        </p>
      {:else if canDelete}
        <div class="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
          <div class="min-w-0">
            <p class="text-sm font-medium">{m.settings_circle_danger_zone_delete_title()}</p>
            <p class="mt-px text-[13px] text-muted-foreground">
              {m.settings_circle_danger_zone_delete_description()}
            </p>
          </div>
          <DeleteCircleModal
            {name}
            {slug}
            triggerLabel={m.settings_circle_danger_zone_delete_action()}
            triggerVariant="secondary"
            triggerClass="h-8 shrink-0 rounded-md px-3 text-[13px]"
          />
        </div>
      {/if}
    </div>
  </section>
{/if}
