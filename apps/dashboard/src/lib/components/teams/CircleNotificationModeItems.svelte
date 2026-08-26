<script lang="ts">
  import type { TeamNotificationMode } from "@reintersect/zero/mutations";
  import Check from "@lucide/svelte/icons/check";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    notificationMode: TeamNotificationMode | null | undefined;
    teamSlug: string;
  }

  const { notificationMode, teamSlug }: Props = $props();

  const selectedMode = $derived<TeamNotificationMode>(
    notificationMode === "all" ? "all" : "relevant",
  );
  const updateNotificationMode = useZeroMutation(() => ({
    errorMessage: "Failed to update circle notifications",
    mutator: mutators.teamMember.setNotificationMode,
  }));

  const setMode = (newMode: TeamNotificationMode) => {
    if (newMode === selectedMode) return;

    void updateNotificationMode.mutate({ teamSlug, notificationMode: newMode });
  };
</script>

<DropdownContextMenu.RadioGroup value={selectedMode}>
  <DropdownContextMenu.RadioItem
    value="all"
    closeOnSelect={false}
    disabled={notificationMode === undefined || updateNotificationMode.isPending}
    textValue="All activity"
    onSelect={() => void setMode("all")}
  >
    {#snippet children({ checked })}
      <span class="grid w-full grid-cols-[minmax(0,1fr)_14px] items-start gap-2">
        <span class="min-w-0">
          <span class="block">All activity</span>
          <span class="block text-[11px] leading-[1.4] text-muted-foreground">
            Every post and reply
          </span>
        </span>
        {#if checked}
          <Check class="mt-[3px] size-3.5" />
        {/if}
      </span>
    {/snippet}
  </DropdownContextMenu.RadioItem>

  <DropdownContextMenu.RadioItem
    value="relevant"
    closeOnSelect={false}
    disabled={notificationMode === undefined || updateNotificationMode.isPending}
    textValue="Relevant activity"
    onSelect={() => void setMode("relevant")}
  >
    {#snippet children({ checked })}
      <span class="grid w-full grid-cols-[minmax(0,1fr)_14px] items-start gap-2">
        <span class="min-w-0">
          <span class="block">Relevant activity</span>
          <span class="block text-[11px] leading-[1.4] text-muted-foreground">
            Mentions and posts you follow
          </span>
        </span>
        {#if checked}
          <Check class="mt-[3px] size-3.5" />
        {/if}
      </span>
    {/snippet}
  </DropdownContextMenu.RadioItem>
</DropdownContextMenu.RadioGroup>
